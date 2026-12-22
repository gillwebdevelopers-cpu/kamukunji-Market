alter table public.products
  add column if not exists image_urls text[] not null default '{}';

grant insert (image_urls, in_stock, verification_status, is_fyp_post)
on public.products to authenticated;
