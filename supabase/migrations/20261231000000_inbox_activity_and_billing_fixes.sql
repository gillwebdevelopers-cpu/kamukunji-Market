alter table public.platform_billing_payments
  add column if not exists paystack_reference text;

update public.platform_billing_payments
set paystack_reference = reference
where paystack_reference is null;

create unique index if not exists platform_billing_payments_paystack_reference_idx
  on public.platform_billing_payments (paystack_reference)
  where paystack_reference is not null;

update storage.buckets
set file_size_limit = 52428800
where id = 'fyp-videos';

create table if not exists public.profile_views (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  viewer_id uuid not null references auth.users(id) on delete cascade,
  viewed_on date not null default current_date,
  viewed_at timestamptz not null default timezone('utc', now()),
  constraint profile_views_not_self check (profile_id <> viewer_id),
  constraint profile_views_once_per_day unique (profile_id, viewer_id, viewed_on)
);

create index if not exists profile_views_profile_viewed_idx
  on public.profile_views (profile_id, viewed_at desc);
alter table public.profile_views enable row level security;
revoke all on public.profile_views from public, anon, authenticated;
grant select on public.profile_views to authenticated;

drop policy if exists "Users view visitors to their profile" on public.profile_views;
create policy "Users view visitors to their profile"
on public.profile_views for select to authenticated
using (profile_id = (select auth.uid()));

create or replace function public.record_profile_view(p_profile_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null or p_profile_id is null or p_profile_id = viewer then
    return false;
  end if;

  insert into public.profile_views (profile_id, viewer_id)
  values (p_profile_id, viewer)
  on conflict (profile_id, viewer_id, viewed_on)
  do update set viewed_at = excluded.viewed_at;
  return true;
end;
$$;
revoke all on function public.record_profile_view(uuid) from public, anon;
grant execute on function public.record_profile_view(uuid) to authenticated;

create table if not exists public.inbox_notification_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  activity_seen_at timestamptz not null default timezone('utc', now())
);
alter table public.inbox_notification_state enable row level security;
revoke all on public.inbox_notification_state from public, anon, authenticated;
grant select on public.inbox_notification_state to authenticated;

drop policy if exists "Users view their inbox notification state" on public.inbox_notification_state;
create policy "Users view their inbox notification state"
on public.inbox_notification_state for select to authenticated
using (user_id = (select auth.uid()));

create or replace function public.mark_inbox_activity_seen()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Sign in to update inbox activity.';
  end if;

  insert into public.inbox_notification_state (user_id, activity_seen_at)
  values (current_user_id, timezone('utc', now()))
  on conflict (user_id) do update
    set activity_seen_at = excluded.activity_seen_at;
end;
$$;
revoke all on function public.mark_inbox_activity_seen() from public, anon;
grant execute on function public.mark_inbox_activity_seen() to authenticated;

create or replace function public.get_inbox_unread_count()
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  activity_seen timestamptz;
begin
  if current_user_id is null then
    return 0;
  end if;

  select inbox_notification_state.activity_seen_at
  into activity_seen
  from public.inbox_notification_state
  where inbox_notification_state.user_id = current_user_id;
  activity_seen := coalesce(activity_seen, timezone('utc', now()));

  return
    (select count(*)::integer
     from public.direct_messages
     where recipient_id = current_user_id and read_at is null)
    +
    (select count(*)::integer
     from public.shop_follows
     join public.shops on shops.id = shop_follows.shop_id
     where shops.owner_id = current_user_id
       and shop_follows.created_at > activity_seen)
    +
    (select count(*)::integer
     from public.market_interaction_events
     join public.products on products.id = market_interaction_events.product_id
     join public.shops on shops.id = products.shop_id
     where shops.owner_id = current_user_id
       and market_interaction_events.action in ('like', 'share', 'comment', 'favorite')
       and market_interaction_events.created_at > activity_seen)
    +
    (select count(*)::integer
     from public.profile_views
     where profile_id = current_user_id
       and viewed_at > activity_seen);
end;
$$;
revoke all on function public.get_inbox_unread_count() from public, anon;
grant execute on function public.get_inbox_unread_count() to authenticated;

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
  with owned_shops as (
    select shops.id
    from public.shops
    where shops.owner_id = (select auth.uid())
  ), own_video_count as (
    select count(distinct video_posts.id)::numeric as total
    from public.video_posts
    join owned_shops on owned_shops.id = video_posts.shop_id
    where video_posts.status = 'published'
  ), candidate_activity as (
    select
      market_interaction_events.user_id,
      count(*) filter (
        where market_interaction_events.action in ('like', 'comment', 'share', 'favorite')
      )::integer as interaction_count,
      count(distinct video_posts.id) filter (
        where market_interaction_events.action = 'like'
      )::numeric as liked_video_count
    from public.market_interaction_events
    join public.products on products.id = market_interaction_events.product_id
    join owned_shops on owned_shops.id = products.shop_id
    left join public.video_posts
      on video_posts.shop_id = products.shop_id
      and video_posts.product_id = products.id
      and video_posts.status = 'published'
    where market_interaction_events.action in ('like', 'comment', 'share', 'favorite')
    group by market_interaction_events.user_id
  )
  select
    directory.id,
    directory.full_name,
    directory.role,
    directory.avatar_url,
    directory.follower_count,
    directory.following_count,
    coalesce(candidate_activity.interaction_count, 0)::integer
  from public.public_profile_directory as directory
  left join candidate_activity on candidate_activity.user_id = directory.id
  cross join own_video_count
  where directory.id <> (select auth.uid())
  order by
    exists (
      select 1
      from owned_shops
      join public.shop_follows as follows_my_shop
        on follows_my_shop.shop_id = owned_shops.id
      join public.shops as their_shop
        on their_shop.owner_id = directory.id
      join public.shop_follows as follows_their_shop
        on follows_their_shop.shop_id = their_shop.id
      where follows_my_shop.user_id = directory.id
        and follows_their_shop.user_id = (select auth.uid())
    ) desc,
    (
      own_video_count.total > 0
      and coalesce(candidate_activity.liked_video_count, 0) / own_video_count.total >= 0.4
    ) desc,
    (coalesce(candidate_activity.interaction_count, 0) >= 3) desc,
    coalesce(candidate_activity.interaction_count, 0) desc,
    directory.follower_count desc,
    directory.full_name
  limit 20;
$$;
revoke all on function public.get_message_suggestions() from public, anon;
grant execute on function public.get_message_suggestions() to authenticated;
