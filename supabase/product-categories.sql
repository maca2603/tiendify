
-- Add public product categories and creation dates to the safe storefront view.
-- Run after supabase/schema.sql. This migration is additive and re-runnable.

begin;

-- Add category to products without deleting existing data.
alter table public.products
  add column if not exists category text;

-- Allow the seller to manage product categories.
grant select (category, created_at)
  on table public.products to anon, authenticated;

grant insert (category)
  on table public.products to authenticated;

grant update (category)
  on table public.products to authenticated;

-- Recreate the public storefront view.
-- Keep existing columns in their original order and append category.
create or replace view public.storefront_products
with (security_barrier = true, security_invoker = true)
as
select
  p.id,
  p.store_id,
  p.name,
  p.description,
  p.price,
  p.image_urls,
  p.sizes,
  p.colors,
  p.created_at,
  p.category
from public.products as p
where public.storefront_product_is_public(p.id);

comment on view public.storefront_products is
  'Invoker view of available products in published stores; omits stock.';

-- Restore the intended public read permissions.
revoke all on public.storefront_products
  from public, anon, authenticated;

grant select on public.storefront_products
  to anon, authenticated;

-- Refresh Supabase API schema cache.
notify pgrst, 'reload schema';

commit;
