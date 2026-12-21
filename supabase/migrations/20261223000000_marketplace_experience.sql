alter table public.platform_settings
  add column if not exists home_hero_image_url text;

alter table public.shops
  add column if not exists storefront_image_url text,
  add column if not exists hero_banner_url text,
  add column if not exists slogan text not null default '',
  add column if not exists whatsapp_number text not null default '';

alter table public.shops
  alter column theme_config set default
    '{"backgroundColor":"#FFFFFF","accentColor":"#F59E0B"}'::jsonb;

alter table public.profiles
  add column if not exists delivery_county text not null default '',
  add column if not exists delivery_town text not null default '',
  add column if not exists privacy_consent_at timestamptz;

alter table public.products
  drop constraint if exists products_category_allowed;
alter table public.products
  add constraint products_category_allowed
  check (category in (
    'Utensils & Kitchenware',
    'Household Plastics',
    'Carpets & Beddings',
    'Footwear & Bags',
    'Electronics',
    'Hardware & Jua Kali',
    'Cosmetics & Hair',
    'Baby Items & Toys',
    'Utensils',
    'Stationery',
    'Hardware'
  )) not valid;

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
  insert into public.profiles as current_profile (
    id, full_name, phone_number, role, delivery_county, delivery_town, privacy_consent_at
  )
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone_number', ''),
    account_role,
    coalesce(new.raw_user_meta_data ->> 'delivery_county', ''),
    coalesce(new.raw_user_meta_data ->> 'delivery_town', ''),
    case when new.raw_user_meta_data ->> 'privacy_consent' = 'true' then now() else null end
  )
  on conflict (id) do update
  set
    full_name = excluded.full_name,
    phone_number = excluded.phone_number,
    role = excluded.role,
    delivery_county = excluded.delivery_county,
    delivery_town = excluded.delivery_town,
    privacy_consent_at = coalesce(current_profile.privacy_consent_at, excluded.privacy_consent_at);
  return new;
end;
$$;

create or replace view public.homepage_settings
with (security_barrier = true)
as
select home_hero_image_url from public.platform_settings where id = 1;
revoke all on public.homepage_settings from public;
grant select on public.homepage_settings to anon, authenticated;

create table if not exists public.store_ads (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  headline text not null check (length(btrim(headline)) between 3 and 120),
  category text not null,
  max_cpc_kes numeric(12, 2) not null check (max_cpc_kes > 0),
  daily_budget_kes numeric(12, 2) not null check (daily_budget_kes > 0),
  daily_spend_kes numeric(12, 2) not null default 0 check (daily_spend_kes >= 0),
  spend_day date not null default current_date,
  search_keywords text[] not null default '{}',
  is_active boolean not null default false,
  click_count integer not null default 0 check (click_count >= 0),
  constraint store_ads_cpc_within_daily_budget check (max_cpc_kes <= daily_budget_kes),
  constraint store_ads_keywords_limited check (cardinality(search_keywords) <= 20),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.store_ads
  add column if not exists category text,
  add column if not exists daily_spend_kes numeric(12, 2) not null default 0,
  add column if not exists spend_day date not null default current_date,
  add column if not exists search_keywords text[] not null default '{}',
  add column if not exists click_count integer not null default 0,
  add column if not exists updated_at timestamptz not null default timezone('utc', now());

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'store_ads' and column_name = 'storefront_preview_url'
  ) then
    alter table public.store_ads alter column storefront_preview_url drop not null;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'store_ads' and column_name = 'featured_categories'
  ) then
    alter table public.store_ads alter column featured_categories drop not null;
    execute 'update public.store_ads set category = featured_categories[1] where category is null and cardinality(featured_categories) > 0';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'store_ads' and column_name = 'keywords'
  ) then
    alter table public.store_ads alter column keywords drop not null;
    execute 'update public.store_ads set search_keywords = keywords where keywords is not null';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'store_ads' and column_name = 'spent_today_kes'
  ) then
    execute 'update public.store_ads set daily_spend_kes = spent_today_kes where spent_today_kes is not null';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'store_ads' and column_name = 'clicks_count'
  ) then
    execute 'update public.store_ads set click_count = clicks_count where clicks_count is not null';
  end if;
end;
$$;

update public.store_ads
set category = 'Utensils & Kitchenware'
where category is null or btrim(category) = '';
alter table public.store_ads
  alter column category set default 'Utensils & Kitchenware',
  alter column category set not null,
  alter column is_active set default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.store_ads'::regclass
      and conname = 'store_ads_cpc_within_daily_budget'
  ) then
    alter table public.store_ads
      add constraint store_ads_cpc_within_daily_budget
      check (max_cpc_kes <= daily_budget_kes) not valid;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.store_ads'::regclass
      and conname = 'store_ads_keywords_limited'
  ) then
    alter table public.store_ads
      add constraint store_ads_keywords_limited
      check (cardinality(search_keywords) <= 20) not valid;
  end if;
end;
$$;

create index if not exists store_ads_active_category_idx
  on public.store_ads (category, max_cpc_kes desc) where is_active;
create index if not exists store_ads_shop_created_idx
  on public.store_ads (shop_id, created_at desc);
alter table public.store_ads enable row level security;
grant select on public.store_ads to anon, authenticated;
grant insert, update, delete on public.store_ads to authenticated;

drop policy if exists "Active storefront ads are public" on public.store_ads;
create policy "Active storefront ads are public"
on public.store_ads for select
to anon, authenticated
using (
  (is_active and (spend_day <> current_date or daily_spend_kes < daily_budget_kes))
  or exists (
    select 1 from public.shops
    where shops.id = store_ads.shop_id and shops.owner_id = (select auth.uid())
  )
  or public.is_super_admin()
);

drop policy if exists "Shop owners manage their storefront ads" on public.store_ads;
create policy "Shop owners manage their storefront ads"
on public.store_ads for all
to authenticated
using (
  exists (
    select 1 from public.shops
    where shops.id = store_ads.shop_id and shops.owner_id = (select auth.uid())
  )
  or public.is_super_admin()
)
with check (
  exists (
    select 1 from public.shops
    where shops.id = store_ads.shop_id and shops.owner_id = (select auth.uid())
  )
  or public.is_super_admin()
);

create table if not exists public.store_ad_click_events (
  ad_id uuid not null references public.store_ads(id) on delete cascade,
  visitor_key uuid not null,
  clicked_on date not null default current_date,
  primary key (ad_id, visitor_key, clicked_on)
);
revoke all on public.store_ad_click_events from public, anon, authenticated;

create or replace function public.track_store_ad_click(p_ad_id uuid, p_visitor_key uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  tracked boolean := false;
begin
  if p_visitor_key is null then
    return false;
  end if;
  insert into public.store_ad_click_events (ad_id, visitor_key)
  values (p_ad_id, p_visitor_key)
  on conflict (ad_id, visitor_key, clicked_on) do nothing;
  if not found then
    return false;
  end if;
  update public.store_ads
  set
    daily_spend_kes = case when spend_day = current_date then daily_spend_kes else 0 end + max_cpc_kes,
    spend_day = current_date,
    click_count = click_count + 1,
    updated_at = timezone('utc', now())
  where id = p_ad_id
    and is_active
    and max_cpc_kes <= daily_budget_kes
    and (
      spend_day <> current_date
      or daily_spend_kes + max_cpc_kes <= daily_budget_kes
    );
  tracked := found;
  if not tracked then
    delete from public.store_ad_click_events
    where ad_id = p_ad_id and visitor_key = p_visitor_key and clicked_on = current_date;
  end if;
  return tracked;
end;
$$;
revoke all on function public.track_store_ad_click(uuid, uuid) from public, authenticated;
grant execute on function public.track_store_ad_click(uuid, uuid) to anon, authenticated;

create table if not exists public.shop_follows (
  user_id uuid not null references auth.users(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, shop_id)
);

create table if not exists public.product_likes (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, product_id)
);

create table if not exists public.saved_products (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, product_id)
);

create table if not exists public.product_video_views (
  product_id uuid not null references public.products(id) on delete cascade,
  visitor_key uuid not null,
  viewed_on date not null default current_date,
  view_count integer not null default 1 check (view_count > 0),
  primary key (product_id, visitor_key, viewed_on)
);

create or replace function public.track_product_video_view(p_product_id uuid, p_visitor_key uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_visitor_key is null or not exists (
    select 1 from public.products
    where id = p_product_id and verification_status = 'approved' and is_fyp_post
  ) then
    return;
  end if;
  insert into public.product_video_views (product_id, visitor_key)
  values (p_product_id, p_visitor_key)
  on conflict (product_id, visitor_key, viewed_on)
  do update set view_count = public.product_video_views.view_count + 1;
end;
$$;
revoke all on function public.track_product_video_view(uuid, uuid) from public, authenticated;
grant execute on function public.track_product_video_view(uuid, uuid) to anon, authenticated;
revoke all on public.product_video_views from public, anon, authenticated;

create or replace view public.product_engagement_summaries
with (security_barrier = true)
as
select
  products.id as product_id,
  coalesce(views.view_count, 0)::integer as view_count,
  coalesce(likes.like_count, 0)::integer as like_count,
  coalesce(comments.comment_count, 0)::integer as comment_count,
  coalesce(follows.follow_count, 0)::integer as follow_count
from public.products
left join (
  select product_id, sum(view_count)::integer as view_count
  from public.product_video_views group by product_id
) as views on views.product_id = products.id
left join (
  select product_id, count(*)::integer as like_count
  from public.product_likes group by product_id
) as likes on likes.product_id = products.id
left join (
  select product_id, count(*)::integer as comment_count
  from public.product_reviews group by product_id
) as comments on comments.product_id = products.id
left join (
  select shops.id as shop_id, count(shop_follows.user_id)::integer as follow_count
  from public.shops left join public.shop_follows on shop_follows.shop_id = shops.id
  group by shops.id
) as follows on follows.shop_id = products.shop_id
where products.verification_status = 'approved';
revoke all on public.product_engagement_summaries from public;
grant select on public.product_engagement_summaries to anon, authenticated;

alter table public.shop_follows enable row level security;
alter table public.product_likes enable row level security;
alter table public.saved_products enable row level security;
grant select, insert, delete on public.shop_follows, public.product_likes, public.saved_products to authenticated;

drop policy if exists "Users manage their shop follows" on public.shop_follows;
create policy "Users manage their shop follows"
on public.shop_follows for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists "Users manage their product likes" on public.product_likes;
create policy "Users manage their product likes"
on public.product_likes for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists "Users manage their saved products" on public.saved_products;
create policy "Users manage their saved products"
on public.saved_products for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create table if not exists public.marketplace_orders (
  id uuid primary key default gen_random_uuid(),
  order_group_id uuid not null unique default gen_random_uuid(),
  buyer_id uuid not null references auth.users(id) on delete restrict,
  combined_seller_notice text not null default '',
  delivery_county text not null,
  delivery_town text not null,
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'packing', 'ready_for_dispatch', 'loaded', 'complete', 'cancelled')),
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.marketplace_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.marketplace_orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  shop_id uuid not null references public.shops(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_price_kes numeric(12, 2) not null check (unit_price_kes > 0),
  transport_price_kes numeric(12, 2) not null default 0 check (transport_price_kes >= 0),
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.order_shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.marketplace_orders(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete restrict,
  carrier text not null default '' check (carrier in (
    '', 'Easy Coach', 'Guardian Angel', 'North Rift Shuttle', 'Modern Coast',
    'Mash Poa', 'Ena Coach', 'Greenline Royal', 'Latema Travellers',
    '2NK Sacco', 'Neno Sacco', 'G4S', 'Wells Fargo', 'Pick-Up Mtaani', 'EMS Kenya'
  )),
  stage text not null default 'packing'
    check (stage in ('packing', 'ready_for_dispatch', 'loaded')),
  transit_towns text[] not null default '{}',
  reached_towns text[] not null default '{}',
  updated_at timestamptz not null default timezone('utc', now()),
  unique (order_id, shop_id)
);

create index if not exists marketplace_orders_buyer_created_idx
  on public.marketplace_orders (buyer_id, created_at desc);
create index if not exists marketplace_order_items_shop_order_idx
  on public.marketplace_order_items (shop_id, order_id);
alter table public.marketplace_orders enable row level security;
alter table public.marketplace_order_items enable row level security;
alter table public.order_shipments enable row level security;
grant select on public.marketplace_orders to authenticated;
grant select on public.marketplace_order_items to authenticated;
grant select, insert, update on public.order_shipments to authenticated;

create or replace function public.can_read_marketplace_order(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null and (
    exists (
      select 1 from public.marketplace_orders
      where id = p_order_id and buyer_id = auth.uid()
    )
    or exists (
      select 1 from public.marketplace_order_items as item
      join public.shops on shops.id = item.shop_id
      where item.order_id = p_order_id and shops.owner_id = auth.uid()
    )
  );
$$;
revoke all on function public.can_read_marketplace_order(uuid) from public, anon;
grant execute on function public.can_read_marketplace_order(uuid) to authenticated;

drop policy if exists "Buyers and sellers can read marketplace orders" on public.marketplace_orders;
create policy "Buyers and sellers can read marketplace orders"
on public.marketplace_orders for select to authenticated
using (public.can_read_marketplace_order(id));
drop policy if exists "Buyers create their own marketplace orders" on public.marketplace_orders;
create policy "Buyers create their own marketplace orders"
on public.marketplace_orders for insert to authenticated
with check (buyer_id = (select auth.uid()));

drop policy if exists "Buyers and sellers can read marketplace items" on public.marketplace_order_items;
create policy "Buyers and sellers can read marketplace items"
on public.marketplace_order_items for select to authenticated
using (
  public.can_read_marketplace_order(order_id)
  or exists (
    select 1 from public.shops
    where shops.id = marketplace_order_items.shop_id and shops.owner_id = (select auth.uid())
  )
);
drop policy if exists "Buyers add marketplace items to their order" on public.marketplace_order_items;
create policy "Buyers add marketplace items to their order"
on public.marketplace_order_items for insert to authenticated
with check (
  exists (
    select 1 from public.marketplace_orders
    where marketplace_orders.id = marketplace_order_items.order_id
      and marketplace_orders.buyer_id = (select auth.uid())
  )
);

drop policy if exists "Order parties can read shipment tracking" on public.order_shipments;
create policy "Order parties can read shipment tracking"
on public.order_shipments for select to authenticated
using (
  exists (
    select 1 from public.marketplace_orders
    where marketplace_orders.id = order_shipments.order_id
      and marketplace_orders.buyer_id = (select auth.uid())
  )
  or exists (
    select 1 from public.shops
    where shops.id = order_shipments.shop_id and shops.owner_id = (select auth.uid())
  )
);
drop policy if exists "Shop owners update shipment tracking" on public.order_shipments;
create policy "Shop owners update shipment tracking"
on public.order_shipments for all to authenticated
using (
  exists (
    select 1 from public.shops
    where shops.id = order_shipments.shop_id and shops.owner_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.shops
    where shops.id = order_shipments.shop_id and shops.owner_id = (select auth.uid())
  )
);

create or replace function public.create_marketplace_order(
  p_items jsonb,
  p_delivery_county text,
  p_delivery_town text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  buyer uuid := auth.uid();
  new_order_id uuid := gen_random_uuid();
  other_sellers text;
  line jsonb;
  item_quantity integer;
  item_transport numeric(12, 2);
  item_product_id uuid;
begin
  if buyer is null then
    raise exception 'Sign in before placing your order.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one product to your cart.';
  end if;
  if coalesce(length(btrim(p_delivery_county)), 0) = 0
    or coalesce(length(btrim(p_delivery_town)), 0) = 0
  then
    raise exception 'Delivery county and town are required.';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = buyer and privacy_consent_at is not null
  ) then
    raise exception 'Accept the privacy and data handling notice before ordering.';
  end if;

  for line in select value from jsonb_array_elements(p_items)
  loop
    item_product_id := (line ->> 'productId')::uuid;
    item_quantity := (line ->> 'quantity')::integer;
    item_transport := coalesce((line ->> 'transportPriceKes')::numeric, 0);
    if item_quantity < 1 or item_quantity > 10000 or item_transport < 0 then
      raise exception 'Cart quantity or transport price is invalid.';
    end if;
    if not exists (
      select 1 from public.products
      where id = item_product_id and verification_status = 'approved' and in_stock
    ) then
      raise exception 'A product in your cart is no longer available.';
    end if;
  end loop;

  select string_agg(
    distinct format(
      '%s — %s, Floor %s, Stall %s; Phone: %s',
      shops.name, shops.building_name, shops.floor_number, shops.stall_number,
      coalesce(nullif(shops.whatsapp_number, ''), 'not provided')
    ),
    E'\n' order by format(
      '%s — %s, Floor %s, Stall %s; Phone: %s',
      shops.name, shops.building_name, shops.floor_number, shops.stall_number,
      coalesce(nullif(shops.whatsapp_number, ''), 'not provided')
    )
  )
  into other_sellers
  from jsonb_array_elements(p_items) as lines(value)
  join public.products on products.id = (lines.value ->> 'productId')::uuid
  join public.shops on shops.id = products.shop_id;

  insert into public.marketplace_orders (
    id, order_group_id, buyer_id, combined_seller_notice, delivery_county, delivery_town
  ) values (
    new_order_id, new_order_id, buyer, coalesce(other_sellers, ''), btrim(p_delivery_county), btrim(p_delivery_town)
  );

  for line in select value from jsonb_array_elements(p_items)
  loop
    item_product_id := (line ->> 'productId')::uuid;
    item_quantity := (line ->> 'quantity')::integer;
    item_transport := coalesce((line ->> 'transportPriceKes')::numeric, 0);
    insert into public.marketplace_order_items (
      order_id, product_id, shop_id, quantity, unit_price_kes, transport_price_kes
    )
    select new_order_id, products.id, products.shop_id, item_quantity,
      products.retail_price, item_transport
    from public.products
    where products.id = item_product_id;
  end loop;

  insert into public.order_shipments (order_id, shop_id)
  select new_order_id, distinct_shops.shop_id
  from (
    select distinct products.shop_id
    from jsonb_array_elements(p_items) as lines(value)
    join public.products on products.id = (lines.value ->> 'productId')::uuid
  ) as distinct_shops;

  update public.profiles
  set delivery_county = btrim(p_delivery_county), delivery_town = btrim(p_delivery_town)
  where id = buyer;
  return new_order_id;
end;
$$;
revoke all on function public.create_marketplace_order(jsonb, text, text) from public, anon;
grant execute on function public.create_marketplace_order(jsonb, text, text) to authenticated;
revoke insert on public.marketplace_orders, public.marketplace_order_items from authenticated;

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default timezone('utc', now()),
  read_at timestamptz,
  check (sender_id <> recipient_id)
);
create index if not exists direct_messages_participants_created_idx
  on public.direct_messages (sender_id, recipient_id, created_at desc);
alter table public.direct_messages enable row level security;
grant select, insert on public.direct_messages to authenticated;
grant update (read_at) on public.direct_messages to authenticated;

drop policy if exists "Message participants can read messages" on public.direct_messages;
create policy "Message participants can read messages"
on public.direct_messages for select to authenticated
using (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()));
drop policy if exists "Users can send messages as themselves" on public.direct_messages;
create policy "Users can send messages as themselves"
on public.direct_messages for insert to authenticated
with check (sender_id = (select auth.uid()));
drop policy if exists "Recipients can mark messages read" on public.direct_messages;
create policy "Recipients can mark messages read"
on public.direct_messages for update to authenticated
using (recipient_id = (select auth.uid()))
with check (recipient_id = (select auth.uid()));

drop policy if exists "Profiles visible to message participants" on public.profiles;
create policy "Profiles visible to message participants"
on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or exists (
    select 1 from public.direct_messages
    where (direct_messages.sender_id = (select auth.uid()) and direct_messages.recipient_id = profiles.id)
       or (direct_messages.recipient_id = (select auth.uid()) and direct_messages.sender_id = profiles.id)
  )
);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'direct_messages'
    ) then
      alter publication supabase_realtime add table public.direct_messages;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'order_shipments'
    ) then
      alter publication supabase_realtime add table public.order_shipments;
    end if;
  end if;
end;
$$;
