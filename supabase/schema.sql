-- Tiendify seller data. Run from the Supabase SQL Editor.
-- Re-running this script is transactional and does not delete table rows. It
-- refreshes Tiendify's grants, named RLS policies, functions, and public views.

begin;

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '' check (char_length(description) <= 500),
  logo_url text,
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  price numeric(12, 2) not null check (price >= 0),
  image_urls text[] not null default '{}',
  sizes text[] not null default '{}',
  colors text[] not null default '{}',
  stock integer not null default 0 check (stock >= 0),
  is_available boolean not null default true,
  category text,
  created_at timestamptz not null default now()
);

alter table public.products
  add column if not exists category text;

create index if not exists products_store_created_at_idx
  on public.products (store_id, created_at desc);

alter table public.stores enable row level security;
alter table public.products enable row level security;

-- Base-table SELECT exposes only storefront-safe columns. Seller-only columns
-- (stores.owner_id and products.stock) are available through owner-checked RPCs.
revoke all on table public.stores from public, anon, authenticated;
revoke all on table public.products from public, anon, authenticated;

grant select (id, name, slug, description, logo_url, is_published)
  on table public.stores to anon, authenticated;
grant insert (owner_id, name, slug, description, logo_url)
  on table public.stores to authenticated;
grant update (name, description, logo_url, is_published)
  on table public.stores to authenticated;
grant delete on table public.stores to authenticated;

grant select (
  id,
  store_id,
  name,
  description,
  price,
  image_urls,
  sizes,
  colors,
  is_available,
  category,
  created_at
) on table public.products to anon, authenticated;
grant insert (
  store_id,
  name,
  description,
  price,
  image_urls,
  sizes,
  colors,
  stock,
  is_available,
  category
) on table public.products to authenticated;
grant update (
  store_id,
  name,
  description,
  price,
  image_urls,
  sizes,
  colors,
  stock,
  is_available,
  category
) on table public.products to authenticated;
grant delete on table public.products to authenticated;

-- Used by owner RLS checks without granting SELECT on stores.owner_id.
create or replace function public.seller_owns_store(target_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.stores as s
    where s.id = target_store_id
      and s.owner_id = auth.uid()
  );
$$;

-- The public product view and policy need to test stock without exposing it.
create or replace function public.storefront_product_is_public(target_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.products as p
    join public.stores as s on s.id = p.store_id
    where p.id = target_product_id
      and p.is_available = true
      and p.stock > 0
      and s.is_published = true
  );
$$;

-- Owner-only read APIs retain the seller dashboard's private fields without
-- granting broad SELECT access to owner_id or stock.
create or replace function public.seller_get_my_store()
returns setof public.stores
language sql
stable
security definer
set search_path = ''
as $$
  select s.*
  from public.stores as s
  where s.owner_id = auth.uid();
$$;

create or replace function public.seller_get_my_products()
returns setof public.products
language sql
stable
security definer
set search_path = ''
as $$
  select p.*
  from public.products as p
  join public.stores as s on s.id = p.store_id
  where s.owner_id = auth.uid()
  order by p.created_at desc;
$$;

-- CREATE OR REPLACE does not change an existing function's owner. Ensure every
-- SECURITY DEFINER function runs with the trusted postgres role's table access,
-- rather than relying on whichever role originally created it.
alter function public.seller_owns_store(uuid) owner to postgres;
alter function public.storefront_product_is_public(uuid) owner to postgres;
alter function public.seller_get_my_store() owner to postgres;
alter function public.seller_get_my_products() owner to postgres;

revoke all on function public.seller_owns_store(uuid) from public, anon, authenticated;
grant execute on function public.seller_owns_store(uuid) to authenticated;

revoke all on function public.storefront_product_is_public(uuid)
  from public, anon, authenticated;
grant execute on function public.storefront_product_is_public(uuid)
  to anon, authenticated;

revoke all on function public.seller_get_my_store() from public, anon, authenticated;
grant execute on function public.seller_get_my_store() to authenticated;

revoke all on function public.seller_get_my_products() from public, anon, authenticated;
grant execute on function public.seller_get_my_products() to authenticated;

drop policy if exists stores_owner_select on public.stores;
create policy stores_owner_select on public.stores
  for select to authenticated
  using (public.seller_owns_store(id));

drop policy if exists stores_public_select on public.stores;
drop policy if exists stores_public_published_select on public.stores;
create policy stores_public_select on public.stores
  for select to anon, authenticated
  using (is_published = true);

drop policy if exists stores_owner_insert on public.stores;
create policy stores_owner_insert on public.stores
  for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists stores_owner_update on public.stores;
create policy stores_owner_update on public.stores
  for update to authenticated
  using (public.seller_owns_store(id))
  with check (owner_id = auth.uid());

drop policy if exists stores_owner_delete on public.stores;
create policy stores_owner_delete on public.stores
  for delete to authenticated
  using (public.seller_owns_store(id));

drop policy if exists products_owner_select on public.products;
create policy products_owner_select on public.products
  for select to authenticated
  using (public.seller_owns_store(store_id));

drop policy if exists products_public_select on public.products;
drop policy if exists products_public_published_select on public.products;
create policy products_public_select on public.products
  for select to anon, authenticated
  using (public.storefront_product_is_public(id));

drop policy if exists products_owner_insert on public.products;
create policy products_owner_insert on public.products
  for insert to authenticated
  with check (public.seller_owns_store(store_id));

drop policy if exists products_owner_update on public.products;
create policy products_owner_update on public.products
  for update to authenticated
  using (public.seller_owns_store(store_id))
  with check (public.seller_owns_store(store_id));

drop policy if exists products_owner_delete on public.products;
create policy products_owner_delete on public.products
  for delete to authenticated
  using (public.seller_owns_store(store_id));

-- Invoker views preserve the caller's column grants and RLS policies.
-- They expose only public fields; stock and owner_id are deliberately absent.
create or replace view public.storefront_stores
with (security_barrier = true, security_invoker = true)
as
select
  id,
  name,
  slug,
  description,
  logo_url
from public.stores
where is_published = true;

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
  p.category,
  p.created_at
from public.products as p
where public.storefront_product_is_public(p.id);

comment on view public.storefront_stores is
  'Invoker view of published stores; omits owner_id.';
comment on view public.storefront_products is
  'Invoker view of available products in published stores; omits stock.';

revoke all on public.storefront_stores from public, anon, authenticated;
revoke all on public.storefront_products from public, anon, authenticated;
grant select on public.storefront_stores to anon, authenticated;
grant select on public.storefront_products to anon, authenticated;

-- Product images are intentionally public by URL. Public buckets bypass
-- object SELECT checks for direct reads; the SELECT policy below controls
-- authenticated listing/query access to storage.objects.
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'tiendify-media',
  'tiendify-media',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1
    from storage.buckets
    where id = 'tiendify-media'
      and name = 'tiendify-media'
      and public = true
      and file_size_limit = 5242880
      and allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  ) then
    raise exception
      'Bucket tiendify-media already exists with different settings. Review it manually; this script will not change its visibility or settings.';
  end if;
end
$$;

drop policy if exists tiendify_media_owner_select on storage.objects;
create policy tiendify_media_owner_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'tiendify-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists tiendify_media_owner_insert on storage.objects;
create policy tiendify_media_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'tiendify-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists tiendify_media_owner_update on storage.objects;
create policy tiendify_media_owner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'tiendify-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'tiendify-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists tiendify_media_owner_delete on storage.objects;
create policy tiendify_media_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'tiendify-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

commit;
