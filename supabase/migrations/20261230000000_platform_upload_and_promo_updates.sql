alter table public.platform_settings
  add column if not exists launch_promo_active boolean not null default false;

alter table public.platform_billing_payments
  add column if not exists user_id uuid references auth.users(id) on delete cascade;

alter table public.platform_billing_payments
  add column if not exists owner_id uuid references public.profiles(id) on delete cascade;

update public.platform_billing_payments
set user_id = owner_id
where user_id is null;

update public.platform_billing_payments
set owner_id = user_id
where owner_id is null;

alter table public.platform_billing_payments
  alter column user_id set not null,
  alter column owner_id set not null;

alter table public.video_posts
  add column if not exists featured_type text not null default 'product'
    check (featured_type in ('product', 'new_arrival', 'other')),
  add column if not exists featured_text text,
  add column if not exists thumbnail_url text,
  add column if not exists audio_url text;

alter table public.product_transport_rates
  add column if not exists country text not null default 'Kenya';

update storage.buckets
set file_size_limit = 157286400
where id = 'fyp-videos';
