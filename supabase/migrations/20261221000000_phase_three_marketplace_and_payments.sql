alter table public.shops
  add column if not exists map_latitude double precision,
  add column if not exists map_longitude double precision,
  add column if not exists paystack_subaccount_code text;

alter table public.shops
  drop constraint if exists shops_map_coordinates_valid;

alter table public.shops
  add constraint shops_map_coordinates_valid
  check (
    (map_latitude is null and map_longitude is null)
    or (
      map_latitude between -90 and 90
      and map_longitude between -180 and 180
    )
  );

create or replace function public.guard_paystack_subaccount_code()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null
    and not public.is_super_admin()
    and (
      (tg_op = 'INSERT' and new.paystack_subaccount_code is not null)
      or (
        tg_op = 'UPDATE'
        and new.paystack_subaccount_code is distinct from old.paystack_subaccount_code
      )
    )
  then
    raise exception 'Only the server can set a Paystack subaccount code.';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_paystack_subaccount_code() from public, anon, authenticated;

drop trigger if exists guard_shop_paystack_subaccount_code on public.shops;
create trigger guard_shop_paystack_subaccount_code
before insert or update on public.shops
for each row execute function public.guard_paystack_subaccount_code();

alter table public.products
  add column if not exists is_fyp_post boolean not null default true;

grant execute on function public.is_super_admin() to anon;

create table if not exists public.product_orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  buyer_id uuid references auth.users(id) on delete set null,
  product_id uuid not null references public.products(id) on delete restrict,
  shop_id uuid not null references public.shops(id) on delete restrict,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null default 'KES' check (currency = 'KES'),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'failed')),
  created_at timestamptz not null default timezone('utc', now()),
  paid_at timestamptz
);

create index if not exists product_orders_buyer_created_at_idx
  on public.product_orders (buyer_id, created_at desc);

alter table public.product_orders enable row level security;
revoke all on public.product_orders from anon, authenticated;
grant all on public.product_orders to service_role;

drop policy if exists "Products are publicly viewable" on public.products;
create policy "Products are publicly viewable"
on public.products for select
to anon, authenticated
using (
  verification_status = 'approved'
  or public.is_super_admin()
  or exists (
    select 1
    from public.shops
    where shops.id = products.shop_id
      and shops.owner_id = (select auth.uid())
  )
);

drop policy if exists "Restrict product visibility" on public.products;
create policy "Restrict product visibility"
on public.products as restrictive for select
to anon, authenticated
using (
  verification_status = 'approved'
  or public.is_super_admin()
  or exists (
    select 1
    from public.shops
    where shops.id = products.shop_id
      and shops.owner_id = (select auth.uid())
  )
);
