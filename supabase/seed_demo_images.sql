alter table public.products
  add column if not exists image_urls text[] not null default '{}';

update public.products
set images = array[
      case
        when lower(title) like '%plastic chair%' or lower(title) like '%monobloc%' then '/demo-products/plastic-chair.svg'
        when lower(title) like '%jerrycan%' or lower(title) like '%jerry can%' then '/demo-products/jerrycan.svg'
        when lower(title) like '%melamine%' then '/demo-products/melamine-set.svg'
        when lower(title) like '%sufuria%' or lower(title) like '%aluminium pot%' then '/demo-products/sufuria-set.svg'
        when lower(title) like '%granite cookware%' or lower(title) like '%granite casserole%' then '/demo-products/granite-cookware.svg'
        when lower(title) like '%thermos%' or lower(title) like '%vacuum flask%' then '/demo-products/thermos-flask.svg'
        when lower(title) like '%carpet%' or lower(title) like '%rug%' then '/demo-products/living-carpet.svg'
        when lower(title) like '%duvet%' or lower(title) like '%bedding bundle%' then '/demo-products/duvet-set.svg'
        when lower(title) like '%doll shoe%' or lower(title) like '%flat shoe%' then '/demo-products/doll-shoes.svg'
        when lower(title) like '%canvas sneaker%' or lower(title) like '%high-top sneaker%' then '/demo-products/canvas-sneakers.svg'
      end
    ],
    image_urls = array[
      case
        when lower(title) like '%plastic chair%' or lower(title) like '%monobloc%' then '/demo-products/plastic-chair.svg'
        when lower(title) like '%jerrycan%' or lower(title) like '%jerry can%' then '/demo-products/jerrycan.svg'
        when lower(title) like '%melamine%' then '/demo-products/melamine-set.svg'
        when lower(title) like '%sufuria%' or lower(title) like '%aluminium pot%' then '/demo-products/sufuria-set.svg'
        when lower(title) like '%granite cookware%' or lower(title) like '%granite casserole%' then '/demo-products/granite-cookware.svg'
        when lower(title) like '%thermos%' or lower(title) like '%vacuum flask%' then '/demo-products/thermos-flask.svg'
        when lower(title) like '%carpet%' or lower(title) like '%rug%' then '/demo-products/living-carpet.svg'
        when lower(title) like '%duvet%' or lower(title) like '%bedding bundle%' then '/demo-products/duvet-set.svg'
        when lower(title) like '%doll shoe%' or lower(title) like '%flat shoe%' then '/demo-products/doll-shoes.svg'
        when lower(title) like '%canvas sneaker%' or lower(title) like '%high-top sneaker%' then '/demo-products/canvas-sneakers.svg'
      end
    ]
where lower(title) like '%plastic chair%'
   or lower(title) like '%monobloc%'
   or lower(title) like '%jerrycan%'
   or lower(title) like '%jerry can%'
   or lower(title) like '%melamine%'
   or lower(title) like '%sufuria%'
   or lower(title) like '%aluminium pot%'
   or lower(title) like '%granite cookware%'
   or lower(title) like '%granite casserole%'
   or lower(title) like '%thermos%'
   or lower(title) like '%vacuum flask%'
   or lower(title) like '%carpet%'
   or lower(title) like '%rug%'
   or lower(title) like '%duvet%'
   or lower(title) like '%bedding bundle%'
   or lower(title) like '%doll shoe%'
   or lower(title) like '%flat shoe%'
   or lower(title) like '%canvas sneaker%'
   or lower(title) like '%high-top sneaker%';
