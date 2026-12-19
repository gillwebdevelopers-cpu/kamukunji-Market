create_shop_with_free_trial unique index if not exists shops_slug_unique_idx
onublic.shops (slug);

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
