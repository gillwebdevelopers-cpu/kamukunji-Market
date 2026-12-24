alter table public.marketplace_orders
  add column if not exists paystack_reference text,
  add column if not exists paid_at timestamptz;

create unique index if not exists marketplace_orders_paystack_reference_idx
  on public.marketplace_orders (paystack_reference)
  where paystack_reference is not null;

alter table public.platform_settings
  add column if not exists platform_commission_percent numeric(5, 2) not null default 0
    check (platform_commission_percent between 0 and 100);
