create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone_number text not null default '',
  role text not null default 'buyer'
    check (role in ('buyer', 'buyer_seller')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  slug text not null,
  street text not null,
  building_name text not null,
  floor_number text not null,
  stall_number text not null,
  theme_config jsonb not null
    default '{"backgroundColor":"#f7f5ef","accentColor":"#176b45"}'::jsonb,
  is_physically_open boolean not null default false,
  subscription_expires_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint shops_slug_unique unique (slug),
  constraint shops_name_not_blank check (length(btrim(name)) >= 2),
  constraint shops_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

create table if not exists public.platform_settings (
  id smallint primary key,
  free_shops_remaining integer not null default 0
    check (free_shops_remaining >= 0),
  free_trial_days integer not null default 30
    check (free_trial_days >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

insert into public.platform_settings (
  id,
  free_shops_remaining,
  free_trial_days
) values (
  1,
  100,
  30
) on conflict (id) do nothing;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists set_shops_updated_at on public.shops;
create trigger set_shops_updated_at
before update on public.shops
for each row execute function public.set_updated_at();

drop trigger if exists set_platform_settings_updated_at on public.platform_settings;
create trigger set_platform_settings_updated_at
before update on public.platform_settings
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  account_role text;
begin
  account_role := case
    when coalesce(new.raw_user_meta_data ->> 'role', '') = 'buyer_seller'
      then 'buyer_seller'
    else 'buyer'
  end;

  insert into public.profiles (id, full_name, phone_number, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone_number', ''),
    account_role
  )
  on conflict (id) do update
  set
    full_name = excluded.full_name,
    phone_number = excluded.phone_number,
    role = excluded.role;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create unique index if not exists shops_slug_unique_idx
on public.shops (slug);

alter table public.profiles enable row level security;
alter table public.shops enable row level security;
alter table public.platform_settings enable row level security;

drop policy if exists "Profiles are viewable by owner" on public.profiles;
create policy "Profiles are viewable by owner"
on public.profiles for select
to authenticated
using (auth.uid() = id);

drop policy if exists "Profiles can be inserted by owner" on public.profiles;
create policy "Profiles can be inserted by owner"
on public.profiles for insert
to authenticated
with check (auth.uid() = id);

drop policy if exists "Profiles can be updated by owner" on public.profiles;
create policy "Profiles can be updated by owner"
on public.profiles for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

drop policy if exists "Shops are publicly viewable" on public.shops;
create policy "Shops are publicly viewable"
on public.shops for select
to anon, authenticated
using (true);

drop policy if exists "Shop owners can insert their shops" on public.shops;
create policy "Shop owners can insert their shops"
on public.shops for insert
to authenticated
with check (auth.uid() = owner_id);

drop policy if exists "Shop owners can update their shops" on public.shops;
create policy "Shop owners can update their shops"
on public.shops for update
to authenticated
using (auth.uid() = owner_id)
with check (auth.uid() = owner_id);

drop policy if exists "Shop owners can delete their shops" on public.shops;
create policy "Shop owners can delete their shops"
on public.shops for delete
to authenticated
using (auth.uid() = owner_id);

drop policy if exists "Platform settings are viewable by authenticated users" on public.platform_settings;
create policy "Platform settings are viewable by authenticated users"
on public.platform_settings for select
to authenticated
using (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.shops to authenticated;
grant select on public.shops to anon;
grant select on public.platform_settings to authenticated;

create or replace function public.create_shop_with_free_trial(
  p_name text,
  p_slug text,
  p_street text,
  p_building_name text,
  p_floor_number text,
  p_stall_number text,
  p_theme_config jsonb
)
returns table (slug text, subscription_expires_at timestamptz)
language plpgsql
security definer 
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  new_shop_id uuid;
  trial_days integer;
begin
  if current_user_id is null then
    raise exception 'Sign in before creating a shop.';
  end if;

  if coalesce(length(trim(p_name)), 0) < 2
    or coalesce(p_slug, '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or coalesce(length(trim(p_street)), 0) = 0
    or coalesce(length(trim(p_building_name)), 0) = 0
    or coalesce(length(trim(p_floor_number)), 0) = 0
    or coalesce(length(trim(p_stall_number)), 0) = 0
  then
    raise exception 'Shop name, URL, and market location details are required.';
  end if;

  if p_theme_config is null
    or jsonb_typeof(p_theme_config) <> 'object'
    or coalesce(p_theme_config ->> 'backgroundColor', '') !~ '^#[0-9A-Fa-f]{6}$'
    or coalesce(p_theme_config ->> 'accentColor', '') !~ '^#[0-9A-Fa-f]{6}$'
  then
    raise exception 'Choose valid background and accent colors.';
  end if;

  if not exists (
    select 1
    from public.profiles
    where id = current_user_id
      and role = 'buyer_seller'
  ) then
    raise exception 'Only Buyer & Seller accounts can create a shop.';
  end if;

  if not exists (
    select 1
    from public.platform_settings
    where id = 1
  ) then
    raise exception 'Platform settings (id = 1) are not configured.';
  end if;

  insert into public.shops (
    owner_id,
    name,
    slug,
    street,
    building_name,
    floor_number,
    stall_number,
    theme_config,
    is_physically_open,
    subscription_expires_at
  )
  values (
    current_user_id,
    p_name,
    p_slug,
    p_street,
    p_building_name,
    p_floor_number,
    p_stall_number,
    p_theme_config,
    false,
    null
  )
  returning id into new_shop_id;

  update public.platform_settings
  set free_shops_remaining = free_shops_remaining - 1
  where id = 1
    and free_shops_remaining > 0
  returning free_trial_days into trial_days;

  if found then
    update public.shops
    set subscription_expires_at = now() + (trial_days * interval '1 day')
    where id = new_shop_id;
  end if;

  return query
  select created_shop.slug, created_shop.subscription_expires_at
  from public.shops as created_shop
  where created_shop.id = new_shop_id;
end;
$$;

revoke all on function public.create_shop_with_free_trial(
  text, text, text, text, text, text, jsonb
) from public, anon;
grant execute on function public.create_shop_with_free_trial(
  text, text, text, text, text, text, jsonb
) to authenticated;
