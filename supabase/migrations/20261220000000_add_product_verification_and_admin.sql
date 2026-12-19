alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('buyer', 'buyer_seller', 'super_admin'));

alter table public.shops
  add column if not exists is_verified boolean not null default false,
  add column if not exists is_sponsored boolean not null default false;

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  title text not null,
  category text not null,
  retail_price numeric(12, 2) not null,
  wholesale_price numeric(12, 2) not null,
  minimum_order_quantity integer not null default 1,
  images text[] not null default '{}',
  verification_video_url text not null,
  verification_status text not null default 'pending',
  in_stock boolean not null default true,
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.products
  add column if not exists shop_id uuid references public.shops(id) on delete cascade,
  add column if not exists title text,
  add column if not exists category text,
  add column if not exists retail_price numeric(12, 2),
  add column if not exists wholesale_price numeric(12, 2),
  add column if not exists minimum_order_quantity integer not null default 1,
  add column if not exists images text[] not null default '{}',
  add column if not exists verification_video_url text,
  add column if not exists verification_status text not null default 'pending',
  add column if not exists in_stock boolean not null default true,
  add column if not exists created_at timestamptz not null default timezone('utc', now());

update public.products
set verification_status = 'pending'
where verification_status is null;

update public.products
set in_stock = true
where in_stock is null;

alter table public.products
  alter column verification_status set default 'pending',
  alter column verification_status set not null,
  alter column in_stock set default true,
  alter column in_stock set not null,
  alter column images set default '{}',
  alter column images set not null;

create index if not exists products_shop_id_created_at_idx
  on public.products (shop_id, created_at desc);

do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'products'
  ) then
    alter publication supabase_realtime add table public.products;
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_category_allowed'
  ) then
    alter table public.products
      add constraint products_category_allowed
      check (category is not null and category in (
        'Household Plastics',
        'Carpets & Beddings',
        'Footwear & Bags',
        'Electronics',
        'Utensils',
        'Stationery',
        'Hardware'
      )) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_prices_positive'
  ) then
    alter table public.products
      add constraint products_prices_positive
      check (
        retail_price is not null
        and wholesale_price is not null
        and retail_price > 0
        and wholesale_price > 0
      ) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_minimum_order_positive'
  ) then
    alter table public.products
      add constraint products_minimum_order_positive
      check (minimum_order_quantity > 0) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_image_count_allowed'
  ) then
    alter table public.products
      add constraint products_image_count_allowed
      check (cardinality(images) between 1 and 5) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_verification_status_allowed'
  ) then
    alter table public.products
      add constraint products_verification_status_allowed
      check (verification_status in ('pending', 'approved', 'rejected')) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_required_fields_present'
  ) then
    alter table public.products
      add constraint products_required_fields_present
      check (
        shop_id is not null
        and title is not null
        and length(btrim(title)) > 0
        and verification_video_url is not null
        and length(btrim(verification_video_url)) > 0
      ) not valid;
  end if;
end;
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'super_admin'
  );
$$;

revoke all on function public.is_super_admin() from public, anon;
grant execute on function public.is_super_admin() to authenticated;

create or replace function public.guard_privileged_updates()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null and not public.is_super_admin() then
    if tg_table_name = 'profiles' then
      if tg_op = 'INSERT' and new.role = 'super_admin' then
        raise exception 'Only a super admin can assign the super admin role.';
      elsif tg_op = 'UPDATE' and new.role is distinct from old.role then
        raise exception 'Only a super admin can change account roles.';
      end if;
    end if;

    if tg_table_name = 'shops' then
      if tg_op = 'INSERT' and (new.is_verified or new.is_sponsored) then
        raise exception 'Only a super admin can set shop verification or sponsorship.';
      elsif tg_op = 'UPDATE' and (
        new.is_verified is distinct from old.is_verified
        or new.is_sponsored is distinct from old.is_sponsored
      ) then
        raise exception 'Only a super admin can change shop verification or sponsorship.';
      end if;
    end if;

    if tg_table_name = 'products' then
      if tg_op = 'INSERT' and (
        new.verification_status is distinct from 'pending'
        or new.in_stock is distinct from true
        or not exists (
          select 1
          from public.shops
          where shops.id = new.shop_id
            and shops.owner_id = auth.uid()
        )
      ) then
        raise exception 'Sellers can only submit their own products for pending verification.';
      elsif tg_op = 'UPDATE' and (
        new.verification_status is distinct from old.verification_status
        or new.verification_video_url is distinct from old.verification_video_url
      ) then
        raise exception 'Only a super admin can change product verification.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists guard_profile_privileged_updates on public.profiles;
create trigger guard_profile_privileged_updates
before insert or update on public.profiles
for each row execute function public.guard_privileged_updates();

drop trigger if exists guard_shop_privileged_updates on public.shops;
create trigger guard_shop_privileged_updates
before insert or update on public.shops
for each row execute function public.guard_privileged_updates();

drop trigger if exists guard_product_privileged_updates on public.products;
create trigger guard_product_privileged_updates
before insert or update on public.products
for each row execute function public.guard_privileged_updates();

alter table public.products enable row level security;

drop policy if exists "Products are publicly viewable" on public.products;
create policy "Products are publicly viewable"
on public.products for select
to anon, authenticated
using (true);

drop policy if exists "Restrict product visibility" on public.products;
create policy "Restrict product visibility"
on public.products as restrictive for select
to anon, authenticated
using (true);

drop policy if exists "Shop owners can add pending products" on public.products;
create policy "Shop owners can add pending products"
on public.products for insert
to authenticated
with check (
  verification_status = 'pending'
  and in_stock = true
  and exists (
    select 1
    from public.shops
    where shops.id = products.shop_id
      and shops.owner_id = (select auth.uid())
  )
);

drop policy if exists "Restrict product insertion to shop owners" on public.products;
create policy "Restrict product insertion to shop owners"
on public.products as restrictive for insert
to authenticated
with check (
  verification_status = 'pending'
  and in_stock = true
  and exists (
    select 1
    from public.shops
    where shops.id = products.shop_id
      and shops.owner_id = (select auth.uid())
  )
);

drop policy if exists "Shop owners and admins can update products" on public.products;
create policy "Shop owners and admins can update products"
on public.products for update
to authenticated
using (
  public.is_super_admin()
  or exists (
    select 1
    from public.shops
    where shops.id = products.shop_id
      and shops.owner_id = (select auth.uid())
  )
)
with check (
  public.is_super_admin()
  or exists (
    select 1
    from public.shops
    where shops.id = products.shop_id
      and shops.owner_id = (select auth.uid())
  )
);

drop policy if exists "Restrict product updates to owners and admins" on public.products;
create policy "Restrict product updates to owners and admins"
on public.products as restrictive for update
to authenticated
using (
  public.is_super_admin()
  or exists (
    select 1
    from public.shops
    where shops.id = products.shop_id
      and shops.owner_id = (select auth.uid())
  )
)
with check (
  public.is_super_admin()
  or exists (
    select 1
    from public.shops
    where shops.id = products.shop_id
      and shops.owner_id = (select auth.uid())
  )
);

revoke all on public.products from anon, authenticated;
grant select on public.products to anon, authenticated;
grant insert (
  shop_id,
  title,
  category,
  retail_price,
  wholesale_price,
  minimum_order_quantity,
  images,
  verification_video_url
) on public.products to authenticated;
grant update (in_stock, verification_status) on public.products to authenticated;

drop policy if exists "Super admins can update shops" on public.shops;
create policy "Super admins can update shops"
on public.shops for update
to authenticated
using (public.is_super_admin())
with check (public.is_super_admin());

drop policy if exists "Super admins can update platform settings" on public.platform_settings;
create policy "Super admins can update platform settings"
on public.platform_settings for update
to authenticated
using (public.is_super_admin())
with check (public.is_super_admin());

drop policy if exists "Restrict platform settings updates to admins" on public.platform_settings;
create policy "Restrict platform settings updates to admins"
on public.platform_settings as restrictive for update
to authenticated
using (public.is_super_admin())
with check (public.is_super_admin());

grant update on public.platform_settings to authenticated;

insert into storage.buckets (id, name, public)
values
  ('product-images', 'product-images', true),
  ('verification-videos', 'verification-videos', true)
on conflict (id) do update
set public = excluded.public;

drop policy if exists "Product images are publicly viewable" on storage.objects;
create policy "Product images are publicly viewable"
on storage.objects for select
to anon, authenticated
using (bucket_id in ('product-images', 'verification-videos'));

drop policy if exists "Owners can upload product images" on storage.objects;
create policy "Owners can upload product images"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Owners can upload verification videos" on storage.objects;
create policy "Owners can upload verification videos"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'verification-videos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Restrict product media uploads to owner paths" on storage.objects;
create policy "Restrict product media uploads to owner paths"
on storage.objects as restrictive for insert
to authenticated
with check (
  bucket_id not in ('product-images', 'verification-videos')
  or (storage.foldername(name))[1] = (select auth.uid())::text
);
