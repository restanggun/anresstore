create table public.catalog_product_terms (
  category text not null check (category in ('game', 'prepaid', 'social', 'apps', 'tasks')),
  product_slug text not null check (product_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(product_slug) <= 160),
  terms text not null default '' check (char_length(terms) <= 3000),
  primary key (category, product_slug)
);

alter table public.catalog_product_terms enable row level security;
revoke all on public.catalog_product_terms from public, anon, authenticated;
grant select, insert, update on public.catalog_product_terms to service_role;
