alter table public.products
  add column if not exists description text not null default '',
  add column if not exists specifications jsonb not null default '{}'::jsonb;

grant insert (description, specifications) on public.products to authenticated;

create or replace function public.get_mutual_shop_follow_contacts()
returns table (id uuid, full_name text, role text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct followed_owner.id, followed_owner.full_name, followed_owner.role
  from public.shop_follows as follows_my_shop
  join public.shops as my_shop
    on my_shop.id = follows_my_shop.shop_id
   and my_shop.owner_id = (select auth.uid())
  join public.profiles as follower
    on follower.id = follows_my_shop.user_id
  join public.shop_follows as follows_their_shop
    on follows_their_shop.user_id = (select auth.uid())
  join public.shops as their_shop
    on their_shop.id = follows_their_shop.shop_id
   and their_shop.owner_id = follower.id
  join public.profiles as followed_owner
    on followed_owner.id = follower.id
  where follower.id <> (select auth.uid());
$$;

revoke all on function public.get_mutual_shop_follow_contacts() from public, anon;
grant execute on function public.get_mutual_shop_follow_contacts() to authenticated;
