alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists delivery_sub_county text not null default '';

alter table public.marketplace_orders
  add column if not exists delivery_confirmed_at timestamptz;

create table if not exists public.shop_payout_details (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  method text not null check (method in ('till', 'paybill', 'mobile_money', 'bank')),
  account text not null check (length(btrim(account)) between 2 and 100),
  settlement_bank text not null check (length(btrim(settlement_bank)) between 2 and 40),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'approved', 'rejected')),
  updated_at timestamptz not null default timezone('utc', now())
);
alter table public.shop_payout_details enable row level security;
grant select, insert, update on public.shop_payout_details to authenticated;

drop policy if exists "Shop owners and super admin view payout details" on public.shop_payout_details;
create policy "Shop owners and super admin view payout details"
on public.shop_payout_details for select to authenticated
using (
  exists (
    select 1 from public.shops
    where shops.id = shop_payout_details.shop_id and shops.owner_id = (select auth.uid())
  )
  or (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'gillwebdevelopers@gmail.com'
    and public.is_super_admin()
  )
);

drop policy if exists "Shop owners submit payout details" on public.shop_payout_details;
create policy "Shop owners submit payout details"
on public.shop_payout_details for insert to authenticated
with check (
  status = 'pending'
  and exists (
    select 1 from public.shops
    where shops.id = shop_payout_details.shop_id and shops.owner_id = (select auth.uid())
  )
);

drop policy if exists "Shop owners update payout details" on public.shop_payout_details;
create policy "Shop owners update payout details"
on public.shop_payout_details for update to authenticated
using (
  exists (
    select 1 from public.shops
    where shops.id = shop_payout_details.shop_id
      and shops.owner_id = (select auth.uid())
      and shop_payout_details.status <> 'approved'
  )
)
with check (
  status = 'pending'
  and exists (
    select 1 from public.shops
    where shops.id = shop_payout_details.shop_id and shops.owner_id = (select auth.uid())
  )
);

create or replace function public.guard_shop_payout_approval()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if current_setting('request.jwt.claim.role', true) = 'service_role'
    or (
      lower(coalesce(auth.jwt() ->> 'email', '')) = 'gillwebdevelopers@gmail.com'
      and public.is_super_admin()
    )
  then
    return new;
  end if;

  if new.status <> 'pending'
    or (tg_op = 'UPDATE' and old.status = 'processing')
  then
    raise exception 'Only the Super Admin can approve payout details.';
  end if;

  return new;
end;
$$;
revoke all on function public.guard_shop_payout_approval() from public, anon, authenticated;
drop trigger if exists guard_shop_payout_approval on public.shop_payout_details;
create trigger guard_shop_payout_approval
before insert or update on public.shop_payout_details
for each row execute function public.guard_shop_payout_approval();

alter table public.store_ads
  add column if not exists featured_product_ids uuid[] not null default '{}';
alter table public.store_ads
  drop constraint if exists store_ads_featured_products_limited;
alter table public.store_ads
  add constraint store_ads_featured_products_limited
  check (cardinality(featured_product_ids) <= 5) not valid;

create table if not exists public.video_posts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  video_url text not null,
  hashtags text[] not null default '{}',
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default timezone('utc', now()),
  constraint video_posts_hashtags_limited check (cardinality(hashtags) <= 30)
);

create index if not exists video_posts_public_created_idx
  on public.video_posts (created_at desc) where status = 'published';
create index if not exists video_posts_hashtags_idx
  on public.video_posts using gin (hashtags);
alter table public.video_posts enable row level security;
grant select on public.video_posts to anon, authenticated;
grant insert, update, delete on public.video_posts to authenticated;

drop policy if exists "Published public videos are viewable" on public.video_posts;
create policy "Published public videos are viewable"
on public.video_posts for select to anon, authenticated
using (
  (
    status = 'published'
    and exists (
      select 1 from public.products
      where products.id = video_posts.product_id
        and products.shop_id = video_posts.shop_id
        and products.verification_status = 'approved'
    )
  )
  or exists (
    select 1 from public.shops
    where shops.id = video_posts.shop_id and shops.owner_id = (select auth.uid())
  )
  or public.is_super_admin()
);

drop policy if exists "Shop owners manage public videos" on public.video_posts;
create policy "Shop owners manage public videos"
on public.video_posts for all to authenticated
using (
  exists (
    select 1 from public.shops
    where shops.id = video_posts.shop_id and shops.owner_id = (select auth.uid())
  )
  or public.is_super_admin()
)
with check (
  exists (
    select 1 from public.shops
    where shops.id = video_posts.shop_id
    and shops.owner_id = (select auth.uid())
    and shops.id = video_posts.shop_id
  )
  and exists (
    select 1 from public.products
    where products.id = video_posts.product_id
      and products.shop_id = video_posts.shop_id
      and products.verification_status = 'approved'
  )
  or public.is_super_admin()
);

create or replace function public.track_product_video_view(p_product_id uuid, p_visitor_key uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_visitor_key is null or not exists (
    select 1
    from public.products
    where products.id = p_product_id
      and products.verification_status = 'approved'
      and (
        products.is_fyp_post
        or exists (
          select 1 from public.video_posts
          where video_posts.product_id = products.id and video_posts.status = 'published'
        )
      )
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

create table if not exists public.market_interaction_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  action text not null check (action in (
    'product_open', 'video_watch', 'like', 'comment', 'favorite', 'share'
  )),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists market_interaction_events_user_created_idx
  on public.market_interaction_events (user_id, created_at desc);
create index if not exists market_interaction_events_product_action_idx
  on public.market_interaction_events (product_id, action, created_at desc);
alter table public.market_interaction_events enable row level security;
grant select, insert on public.market_interaction_events to authenticated;

drop policy if exists "Users record their own product interactions" on public.market_interaction_events;
create policy "Users record their own product interactions"
on public.market_interaction_events for insert to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "Users and shop owners read product interactions" on public.market_interaction_events;
create policy "Users and shop owners read product interactions"
on public.market_interaction_events for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.products
    join public.shops on shops.id = products.shop_id
    where products.id = market_interaction_events.product_id
      and shops.owner_id = (select auth.uid())
  )
);

create table if not exists public.product_transport_rates (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  county text not null check (length(btrim(county)) between 1 and 100),
  sub_county text not null check (length(btrim(sub_county)) between 1 and 100),
  town text not null check (length(btrim(town)) between 1 and 100),
  price_kes numeric(12, 2) not null check (price_kes >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  unique (product_id, county, sub_county, town)
);
create index if not exists product_transport_rates_location_idx
  on public.product_transport_rates (county, sub_county, town);
alter table public.product_transport_rates enable row level security;
grant select on public.product_transport_rates to anon, authenticated;
grant insert, update, delete on public.product_transport_rates to authenticated;

drop policy if exists "Product delivery rates are public" on public.product_transport_rates;
create policy "Product delivery rates are public"
on public.product_transport_rates for select to anon, authenticated using (true);

drop policy if exists "Shop owners manage product delivery rates" on public.product_transport_rates;
create policy "Shop owners manage product delivery rates"
on public.product_transport_rates for all to authenticated
using (
  exists (
    select 1 from public.products
    join public.shops on shops.id = products.shop_id
    where products.id = product_transport_rates.product_id
      and shops.owner_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.products
    join public.shops on shops.id = products.shop_id
    where products.id = product_transport_rates.product_id
      and shops.owner_id = (select auth.uid())
  )
);

create or replace view public.public_profile_directory
with (security_barrier = true)
as
select
  profiles.id,
  profiles.full_name,
  profiles.role,
  coalesce(profiles.avatar_url, owned_shop.logo_url) as avatar_url,
  coalesce(shop_followers.follower_count, 0)::integer as follower_count,
  coalesce(followed_shops.following_count, 0)::integer as following_count
from public.profiles
left join lateral (
  select shops.id, shops.logo_url
  from public.shops
  where shops.owner_id = profiles.id
  order by shops.created_at
  limit 1
) as owned_shop on true
left join lateral (
  select count(*)::integer as follower_count
  from public.shop_follows
  where shop_follows.shop_id = owned_shop.id
) as shop_followers on true
left join lateral (
  select count(*)::integer as following_count
  from public.shop_follows
  where shop_follows.user_id = profiles.id
) as followed_shops on true;
revoke all on public.public_profile_directory from public, anon;
grant select on public.public_profile_directory to authenticated;

create or replace view public.shop_social_summaries
with (security_barrier = true)
as
select
  shops.id as shop_id,
  shops.owner_id,
  count(distinct shop_follows.user_id)::integer as follower_count,
  count(distinct (product_likes.user_id, product_likes.product_id))::integer as total_like_count,
  count(distinct owner_following.shop_id)::integer as following_count
from public.shops
left join public.shop_follows on shop_follows.shop_id = shops.id
left join public.products on products.shop_id = shops.id
left join public.product_likes on product_likes.product_id = products.id
left join public.shop_follows as owner_following on owner_following.user_id = shops.owner_id
group by shops.id, shops.owner_id;
revoke all on public.shop_social_summaries from public;
grant select on public.shop_social_summaries to anon, authenticated;

drop policy if exists "Shop owners can read their shop followers" on public.shop_follows;
create policy "Shop owners can read their shop followers"
on public.shop_follows for select to authenticated
using (
  exists (
    select 1 from public.shops
    where shops.id = shop_follows.shop_id and shops.owner_id = (select auth.uid())
  )
);

create or replace function public.get_message_suggestions()
returns table (
  id uuid,
  full_name text,
  role text,
  avatar_url text,
  follower_count integer,
  following_count integer,
  interaction_count integer
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with my_interactions as (
    select products.shop_id, count(*)::integer as score
    from public.market_interaction_events
    join public.products on products.id = market_interaction_events.product_id
    where market_interaction_events.user_id = (select auth.uid())
    group by products.shop_id
  ), popularity as (
    select shops.owner_id, count(shop_follows.user_id)::integer as followers
    from public.shops
    left join public.shop_follows on shop_follows.shop_id = shops.id
    group by shops.owner_id
  )
  select
    directory.id,
    directory.full_name,
    directory.role,
    directory.avatar_url,
    directory.follower_count,
    directory.following_count,
    coalesce(my_interactions.score, 0)::integer as interaction_count
  from public.public_profile_directory as directory
  left join my_interactions on my_interactions.shop_id = (
    select shops.id from public.shops
    where shops.owner_id = directory.id order by shops.created_at limit 1
  )
  left join popularity on popularity.owner_id = directory.id
  where directory.id <> (select auth.uid())
  order by coalesce(my_interactions.score, 0) desc,
    coalesce(popularity.followers, 0) desc,
    directory.full_name
  limit 20;
$$;
revoke all on function public.get_message_suggestions() from public, anon;
grant execute on function public.get_message_suggestions() to authenticated;

create or replace view public.product_engagement_summaries
with (security_barrier = true)
as
select
  products.id as product_id,
  coalesce(views.view_count, 0)::integer as view_count,
  coalesce(likes.like_count, 0)::integer as like_count,
  coalesce(comments.comment_count, 0)::integer as comment_count,
  coalesce(follows.follow_count, 0)::integer as follow_count,
  coalesce(interactions.share_count, 0)::integer as share_count,
  coalesce(interactions.favorite_count, 0)::integer as favorite_count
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
left join (
  select
    product_id,
    count(*) filter (where action = 'share')::integer as share_count,
    count(*) filter (where action = 'favorite')::integer as favorite_count
  from public.market_interaction_events
  group by product_id
) as interactions on interactions.product_id = products.id
where products.verification_status = 'approved';
revoke all on public.product_engagement_summaries from public;
grant select on public.product_engagement_summaries to anon, authenticated;

grant update (status, delivery_confirmed_at) on public.marketplace_orders to authenticated;
drop policy if exists "Buyers confirm delivery" on public.marketplace_orders;
create policy "Buyers confirm delivery"
on public.marketplace_orders for update to authenticated
using (buyer_id = (select auth.uid()))
with check (
  buyer_id = (select auth.uid())
  and status = 'complete'
  and delivery_confirmed_at is not null
);

insert into storage.buckets (id, name, public)
values ('fyp-videos', 'fyp-videos', true)
on conflict (id) do update set public = true;

drop policy if exists "Public FYP video files are viewable" on storage.objects;
create policy "Public FYP video files are viewable"
on storage.objects for select to anon, authenticated
using (bucket_id = 'fyp-videos');

drop policy if exists "Sellers upload FYP videos in their folder" on storage.objects;
create policy "Sellers upload FYP videos in their folder"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'fyp-videos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
