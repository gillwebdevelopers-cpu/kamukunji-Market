create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text not null check (length(btrim(comment)) between 1 and 1000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (product_id, user_id)
);

create table if not exists public.shop_reviews (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text not null check (length(btrim(comment)) between 1 and 1000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (shop_id, user_id)
);

create index if not exists product_reviews_product_created_at_idx
  on public.product_reviews (product_id, created_at desc);
create index if not exists shop_reviews_shop_created_at_idx
  on public.shop_reviews (shop_id, created_at desc);

alter table public.product_reviews enable row level security;
alter table public.shop_reviews enable row level security;

revoke all on public.product_reviews from anon, authenticated;
revoke all on public.shop_reviews from anon, authenticated;
grant select, insert, update on public.product_reviews to authenticated;
grant select, insert, update on public.shop_reviews to authenticated;

drop policy if exists "Users can read their own product reviews" on public.product_reviews;
create policy "Users can read their own product reviews"
on public.product_reviews for select
to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Users can create their own product reviews" on public.product_reviews;
create policy "Users can create their own product reviews"
on public.product_reviews for insert
to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "Users can update their own product reviews" on public.product_reviews;
create policy "Users can update their own product reviews"
on public.product_reviews for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists "Users can read their own shop reviews" on public.shop_reviews;
create policy "Users can read their own shop reviews"
on public.shop_reviews for select
to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Users can create their own shop reviews" on public.shop_reviews;
create policy "Users can create their own shop reviews"
on public.shop_reviews for insert
to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "Users can update their own shop reviews" on public.shop_reviews;
create policy "Users can update their own shop reviews"
on public.shop_reviews for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create or replace function public.guard_review_identity()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_table_name = 'product_reviews' then
    if new.user_id is distinct from old.user_id
      or new.product_id is distinct from old.product_id
    then
      raise exception 'A review owner and target cannot be changed.';
    end if;
  else
    if new.user_id is distinct from old.user_id
      or new.shop_id is distinct from old.shop_id
    then
      raise exception 'A review owner and target cannot be changed.';
    end if;
  end if;

  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

revoke all on function public.guard_review_identity() from public, anon, authenticated;

drop trigger if exists guard_product_review_identity on public.product_reviews;
create trigger guard_product_review_identity
before update on public.product_reviews
for each row execute function public.guard_review_identity();

drop trigger if exists guard_shop_review_identity on public.shop_reviews;
create trigger guard_shop_review_identity
before update on public.shop_reviews
for each row execute function public.guard_review_identity();

create or replace view public.product_review_public
with (security_barrier = true)
as
select id, product_id as target_id, rating, comment, created_at
from public.product_reviews;

create or replace view public.shop_review_public
with (security_barrier = true)
as
select id, shop_id as target_id, rating, comment, created_at
from public.shop_reviews;

create or replace view public.product_rating_summaries
with (security_barrier = true)
as
select product_id as target_id, round(avg(rating)::numeric, 1) as average_rating,
       count(*)::integer as review_count
from public.product_reviews
group by product_id;

create or replace view public.shop_rating_summaries
with (security_barrier = true)
as
select shop_id as target_id, round(avg(rating)::numeric, 1) as average_rating,
       count(*)::integer as review_count
from public.shop_reviews
group by shop_id;

revoke all on public.product_review_public from public;
revoke all on public.shop_review_public from public;
revoke all on public.product_rating_summaries from public;
revoke all on public.shop_rating_summaries from public;
grant select on public.product_review_public to anon, authenticated;
grant select on public.shop_review_public to anon, authenticated;
grant select on public.product_rating_summaries to anon, authenticated;
grant select on public.shop_rating_summaries to anon, authenticated;
alter table public.shops
  alter column theme_config set default
    '{"backgroundColor":"#F8FAFC","accentColor":"#F59E0B"}'::jsonb;

update public.shops
set theme_config = jsonb_set(
  jsonb_set(theme_config, '{backgroundColor}', '"#F8FAFC"'::jsonb),
  '{accentColor}',
  '"#F59E0B"'::jsonb
)
where theme_config ->> 'backgroundColor' = '#f7f5ef'
  and theme_config ->> 'accentColor' = '#176b45';

