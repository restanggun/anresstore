begin;

-- Rates in rupiah per 1,000 units. Default provider minimums also meet the Rp1,000 QRIS minimum.
with variants (supplier_code, product, slug, section, name, cost, price, description) as (
  values
    ('pusatpanel.28365', 'Facebook', 'facebook', 'Page Likes + Followers', 'Facebook Page Likes + Followers',
      7936, 10400, 'Gunakan link halaman Facebook publik yang memiliki tombol Suka. Refill 30 hari sesuai ketentuan penyedia.'),
    ('pusatpanel.53044', 'YouTube', 'youtube', 'Video Views', 'YouTube Views Video & Shorts',
      8877, 12000, 'Gunakan link video atau Shorts YouTube publik. Layanan menggunakan sumber trafik eksternal.'),
    ('pusatpanel.31287', 'TikTok', 'tiktok', 'Video Likes', 'TikTok Likes · Refill 7 Hari',
      17843, 23500, 'Gunakan link video TikTok publik. Refill 7 hari sesuai ketentuan penyedia.'),
    ('pusatpanel.53666', 'Instagram', 'instagram', 'Followers', 'Instagram Followers · Refill 60 Hari',
      23790, 31000, 'Masukkan username Instagram publik tanpa @. Refill 60 hari sesuai ketentuan penyedia.')
)
insert into public.managed_products (
  id, provider, category, provider_code, supplier_code, product, product_slug, section,
  name, cost_price, price, description, active, fulfillment_mode, service_quantity
)
select gen_random_uuid(), 'pusatpanelsmm', 'social', supplier_code || '-1000', supplier_code, product, slug, section,
  name, cost, price, description, true, 'vipayment', 1000
from variants
on conflict (provider, category, provider_code) do nothing;

commit;
