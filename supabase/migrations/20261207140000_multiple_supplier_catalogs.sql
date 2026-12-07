alter table public.managed_products
  add column if not exists provider_catalog_selected boolean not null default false;
