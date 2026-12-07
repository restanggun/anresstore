begin;

with variants (product, slug, code, section, name, price, duration_days, access_type, guarantee_days) as (
  values
    ('Disney+', 'disney', 'disney-sharing-8u-1m', 'Sharing', 'Sharing 8U - 1 Bulan', 19500, 30, 'sharing', 0),
    ('Disney+', 'disney', 'disney-sharing-8u-3m', 'Sharing', 'Sharing 8U - 3 Bulan', 39000, 90, 'sharing', 0),
    ('Disney+', 'disney', 'disney-sharing-6u-1m', 'Sharing', 'Sharing 6U - 1 Bulan', 25500, 30, 'sharing', 0),
    ('Disney+', 'disney', 'disney-sharing-3u-1m', 'Sharing', 'Sharing 3U (Antilimit) - 1 Bulan', 39000, 30, 'sharing', 0),
    ('Netflix', 'netflix', 'netflix-link-1u-1d', 'Via Link Fullgar', 'Via Link Fullgar Strong 1U (1 Hari)', 4500, 1, 'sharing', 1),
    ('Netflix', 'netflix', 'netflix-link-1u-3d', 'Via Link Fullgar', 'Via Link Fullgar Strong 1U (3 Hari)', 8500, 3, 'sharing', 3),
    ('Netflix', 'netflix', 'netflix-link-1u-7d', 'Via Link Fullgar', 'Via Link Fullgar Strong 1U (7 Hari)', 12000, 7, 'sharing', 7),
    ('Netflix', 'netflix', 'netflix-link-1u-1m', 'Via Link Fullgar', 'Via Link Fullgar Strong 1U (1 Bulan)', 20000, 30, 'sharing', 30),
    ('Netflix', 'netflix', 'netflix-link-semiprivat-7d', 'Via Link Fullgar', 'Via Link Fullgar Strong Semiprivat (7 Hari)', 15500, 7, 'sharing', 7),
    ('Netflix', 'netflix', 'netflix-link-semiprivat-1m', 'Via Link Fullgar', 'Via Link Fullgar Strong Semiprivat (1 Bulan)', 25000, 30, 'sharing', 30),
    ('Netflix', 'netflix', 'netflix-empass-1p2u-1m', 'Strong Empass Fullgar', 'Strong Empass Fullgar 1P2U (1 Bulan)', 23000, 30, 'sharing', 30),
    ('Netflix', 'netflix', 'netflix-empass-1p1u-1m', 'Strong Empass Fullgar', 'Strong Empass Fullgar 1P1U (1 Bulan)', 29000, 30, 'sharing', 30),
    ('Netflix', 'netflix', 'netflix-empass-semiprivat-7d', 'Strong Empass Fullgar', 'Strong Empass Fullgar Semiprivat (7 Hari)', 23000, 7, 'sharing', 7),
    ('Netflix', 'netflix', 'netflix-empass-semiprivat-1m', 'Strong Empass Fullgar', 'Strong Empass Fullgar Semiprivat (1 Bulan)', 32000, 30, 'sharing', 30),
    ('Netflix', 'netflix', 'netflix-legal-privat-1m', 'Strong Legal Paid', 'Strong Legal Paid Privat (1 Bulan)', 159000, 30, 'private', 0)
), inserted as (
  insert into public.managed_products (
    id, provider, category, provider_code, product, product_slug, section,
    name, price, active, fulfillment_mode, supplier_code
  )
  select gen_random_uuid(), 'manual', 'apps', code, product, slug, section, name, price, true, 'manual', code
  from variants
  on conflict (provider, category, provider_code) do nothing
  returning id, provider_code
)
insert into public.premium_product_rules (
  product_id, access_type, duration_days, guarantee_days, guarantee_terms
)
select inserted.id, variants.access_type, variants.duration_days, variants.guarantee_days,
  case
    when variants.slug = 'disney' then 'Garansi mengikuti S&K aplikasi.'
    when variants.access_type = 'private' then 'Akun legal paid dijamin strong. Perubahan kebijakan aplikasi di luar garansi.'
    else 'Perubahan kebijakan aplikasi di luar garansi.'
  end
from inserted
join variants on variants.code = inserted.provider_code;

commit;
