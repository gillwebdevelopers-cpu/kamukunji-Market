alter table public.shops
  add column if not exists founder_offer_position integer;

create unique index if not exists shops_founder_offer_position_idx
  on public.shops (founder_offer_position)
  where founder_offer_position is not null;

alter table public.platform_settings
  add column if not exists founder_accounts_remaining integer not null default 200
    check (founder_accounts_remaining >= 0);

create table if not exists public.shop_ad_wallets (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  balance_kes numeric(12, 2) not null default 0 check (balance_kes >= 0),
  updated_at timestamptz not null default timezone('utc', now())
);
alter table public.shop_ad_wallets enable row level security;
revoke all on public.shop_ad_wallets from public, anon, authenticated;
grant select on public.shop_ad_wallets to authenticated;
grant all on public.shop_ad_wallets to service_role;

drop policy if exists "Shop owners view ad wallet balance" on public.shop_ad_wallets;
create policy "Shop owners view ad wallet balance"
on public.shop_ad_wallets for select to authenticated
using (
  exists (
    select 1 from public.shops
    where shops.id = shop_ad_wallets.shop_id
      and (shops.owner_id = (select auth.uid()) or public.is_super_admin())
  )
);

create or replace function public.shop_ad_wallet_can_fund_click(
  p_shop_id uuid,
  p_cpc_kes numeric
)
returns boolean
language sql
security definer
set search_path = public, pg_temp
as $$
  select p_cpc_kes > 0 and exists (
    select 1 from public.shop_ad_wallets
    where shop_id = p_shop_id and balance_kes >= p_cpc_kes
  );
$$;
revoke all on function public.shop_ad_wallet_can_fund_click(uuid, numeric) from public, anon, authenticated;
grant execute on function public.shop_ad_wallet_can_fund_click(uuid, numeric) to anon, authenticated;

create table if not exists public.platform_billing_payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  billing_type text not null check (billing_type in ('subscription', 'ad_budget')),
  amount_kes numeric(12, 2) not null check (amount_kes > 0),
  reference text not null unique,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  created_at timestamptz not null default timezone('utc', now()),
  paid_at timestamptz
);
alter table public.platform_billing_payments enable row level security;
revoke all on public.platform_billing_payments from public, anon, authenticated;
grant all on public.platform_billing_payments to service_role;

create table if not exists public.platform_admin_notifications (
  id uuid primary key default gen_random_uuid(),
  notification_key text not null unique,
  notification_type text not null,
  title text not null,
  message text not null,
  created_at timestamptz not null default timezone('utc', now()),
  read_at timestamptz
);
alter table public.platform_admin_notifications enable row level security;
revoke all on public.platform_admin_notifications from public, anon, authenticated;
grant select on public.platform_admin_notifications to authenticated;
grant update (read_at) on public.platform_admin_notifications to authenticated;
grant all on public.platform_admin_notifications to service_role;

drop policy if exists "Super admins view platform notifications" on public.platform_admin_notifications;
create policy "Super admins view platform notifications"
on public.platform_admin_notifications for select to authenticated
using (public.is_super_admin());

drop policy if exists "Super admins mark platform notifications read" on public.platform_admin_notifications;
create policy "Super admins mark platform notifications read"
on public.platform_admin_notifications for update to authenticated
using (public.is_super_admin())
with check (public.is_super_admin());

with first_shop_per_owner as (
  select distinct on (owner_id) id, created_at
  from public.shops
  order by owner_id, created_at, id
), ranked_shops as (
  select id, created_at, row_number() over (order by created_at, id)::integer as position
  from first_shop_per_owner
)
update public.shops
set
  founder_offer_position = ranked_shops.position,
  subscription_expires_at = greatest(
    coalesce(public.shops.subscription_expires_at, ranked_shops.created_at + interval '1 year'),
    ranked_shops.created_at + interval '1 year'
  )
from ranked_shops
where public.shops.id = ranked_shops.id
  and ranked_shops.position <= 200;

update public.platform_settings
set founder_accounts_remaining = greatest(
  200 - (select count(*) from public.shops where founder_offer_position is not null),
  0
)
where id = 1;

insert into public.platform_admin_notifications (
  notification_key, notification_type, title, message
)
select
  'founder-cohort-full',
  'founder_cohort_full',
  'First 200 seller accounts reached',
  'The 12-month subscription offer has reached its 200-account limit.'
where exists (
  select 1 from public.shops where founder_offer_position = 200
)
on conflict (notification_key) do nothing;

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
  founder_position integer;
  trial_days integer;
  initial_expiration timestamptz;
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

  if not exists (select 1 from public.platform_settings where id = 1) then
    raise exception 'Platform settings (id = 1) are not configured.';
  end if;

  if not exists (select 1 from public.shops where owner_id = current_user_id) then
    update public.platform_settings
    set founder_accounts_remaining = founder_accounts_remaining - 1
    where id = 1 and founder_accounts_remaining > 0
    returning 200 - founder_accounts_remaining into founder_position;
  end if;

  if founder_position is not null then
    initial_expiration := now() + interval '1 year';
  else
    update public.platform_settings
    set free_shops_remaining = free_shops_remaining - 1
    where id = 1 and free_shops_remaining > 0
    returning free_trial_days into trial_days;
    if found then
      initial_expiration := now() + (trial_days * interval '1 day');
    end if;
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
    subscription_expires_at,
    founder_offer_position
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
    initial_expiration,
    founder_position
  )
  returning id into new_shop_id;

  if founder_position = 200 then
    insert into public.platform_admin_notifications (
      notification_key, notification_type, title, message
    ) values (
      'founder-cohort-full',
      'founder_cohort_full',
      'First 200 seller accounts reached',
      'The 12-month subscription offer has reached its 200-account limit.'
    ) on conflict (notification_key) do nothing;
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

drop policy if exists "Active storefront ads are public" on public.store_ads;
create policy "Active storefront ads are public"
on public.store_ads for select to anon, authenticated
using (
  (
    is_active
    and public.shop_ad_wallet_can_fund_click(shop_id, max_cpc_kes)
    and (
      spend_day <> current_date
      or daily_spend_kes < daily_budget_kes
    )
  )
  or exists (
    select 1 from public.shops
    where shops.id = store_ads.shop_id and shops.owner_id = (select auth.uid())
  )
  or public.is_super_admin()
);

create or replace function public.track_store_ad_click(p_ad_id uuid, p_visitor_key uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_shop_id uuid;
  click_price numeric(12, 2);
  tracked boolean := false;
begin
  if p_visitor_key is null then
    return false;
  end if;

  select shop_id, max_cpc_kes
  into target_shop_id, click_price
  from public.store_ads
  where id = p_ad_id
    and is_active
    and max_cpc_kes <= daily_budget_kes
    and (
      spend_day <> current_date
      or daily_spend_kes + max_cpc_kes <= daily_budget_kes
    )
  for update;
  if not found then
    return false;
  end if;

  insert into public.store_ad_click_events (ad_id, visitor_key)
  values (p_ad_id, p_visitor_key)
  on conflict (ad_id, visitor_key, clicked_on) do nothing;
  if not found then
    return false;
  end if;

  update public.shop_ad_wallets
  set balance_kes = balance_kes - click_price,
      updated_at = timezone('utc', now())
  where shop_id = target_shop_id and balance_kes >= click_price;
  if not found then
    delete from public.store_ad_click_events
    where ad_id = p_ad_id and visitor_key = p_visitor_key and clicked_on = current_date;
    return false;
  end if;

  update public.store_ads
  set
    daily_spend_kes = case when spend_day = current_date then daily_spend_kes else 0 end + click_price,
    spend_day = current_date,
    click_count = click_count + 1,
    updated_at = timezone('utc', now())
  where id = p_ad_id;
  tracked := found;
  if not tracked then
    update public.shop_ad_wallets
    set balance_kes = balance_kes + click_price,
        updated_at = timezone('utc', now())
    where shop_id = target_shop_id;
    delete from public.store_ad_click_events
    where ad_id = p_ad_id and visitor_key = p_visitor_key and clicked_on = current_date;
  end if;
  return tracked;
end;
$$;
revoke all on function public.track_store_ad_click(uuid, uuid) from public, authenticated;
grant execute on function public.track_store_ad_click(uuid, uuid) to anon, authenticated;

create or replace function public.apply_platform_billing_payment(p_reference text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  payment public.platform_billing_payments%rowtype;
  shop_name text;
begin
  select * into payment
  from public.platform_billing_payments
  where reference = p_reference
  for update;
  if not found then
    raise exception 'Platform billing payment was not found.';
  end if;
  if payment.status = 'paid' then
    return true;
  end if;
  if payment.status <> 'pending' then
    return false;
  end if;

  update public.platform_billing_payments
  set status = 'paid', paid_at = timezone('utc', now())
  where id = payment.id;

  select name into shop_name from public.shops where id = payment.shop_id;
  if payment.billing_type = 'subscription' then
    update public.shops
    set subscription_expires_at =
      greatest(coalesce(subscription_expires_at, now()), now()) + interval '1 month'
    where id = payment.shop_id;

    insert into public.platform_admin_notifications (
      notification_key, notification_type, title, message
    ) values (
      'subscription-payment:' || payment.reference,
      'subscription_payment_received',
      'Seller subscription payment received',
      coalesce(shop_name, 'A shop') || ' paid KES '
        || to_char(payment.amount_kes, 'FM999999999990.00') || ' for a one-month subscription.'
    ) on conflict (notification_key) do nothing;
  else
    insert into public.shop_ad_wallets (shop_id, balance_kes)
    values (payment.shop_id, payment.amount_kes)
    on conflict (shop_id) do update
      set balance_kes = public.shop_ad_wallets.balance_kes + excluded.balance_kes,
          updated_at = timezone('utc', now());
  end if;

  return true;
end;
$$;
revoke all on function public.apply_platform_billing_payment(text) from public, anon, authenticated;
grant execute on function public.apply_platform_billing_payment(text) to service_role;
