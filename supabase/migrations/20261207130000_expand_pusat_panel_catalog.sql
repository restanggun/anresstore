begin;

alter table public.managed_products
  add column minimum_quantity integer,
  add column maximum_quantity integer,
  add column target_kind text,
  add constraint managed_products_social_quantity_and_target_check check (
    (category = 'social' or (minimum_quantity is null and maximum_quantity is null and target_kind is null))
    and (minimum_quantity is null or minimum_quantity between 1 and 10000000)
    and (maximum_quantity is null or maximum_quantity between 1 and 10000000)
    and (minimum_quantity is null or maximum_quantity is null or minimum_quantity <= maximum_quantity)
    and (target_kind is null or target_kind in ('username', 'link', 'either'))
  );

-- Rates are per 1,000 units. Store minimums also meet the Rp1,000 QRIS threshold.
-- Store maximums keep these introductory listings within the supplier spending limit.
with variants (sku, product, slug, section, name, cost, price, min_qty, max_qty, target_kind, description) as (
  values
    ('48074', 'Instagram', 'instagram', 'Video Views', 'Instagram Reels Views - Hemat',
      103, 135, 7500, 100000, 'link', 'Gunakan link Reels Instagram publik.'),
    ('54690', 'Instagram', 'instagram', 'Post Likes', 'Instagram Likes Indonesia',
      8705, 11500, 100, 5000, 'link', 'Gunakan link postingan Instagram publik. Layanan Indonesia tanpa refill.'),
    ('54466', 'Instagram', 'instagram', 'Followers', 'Instagram Followers - Hemat',
      9834, 12800, 100, 5000, 'username', 'Masukkan username Instagram publik tanpa @. Layanan tanpa refill.'),
    ('54205', 'TikTok', 'tiktok', 'Video Views', 'TikTok Video Views',
      857, 1150, 1000, 100000, 'link', 'Gunakan link video TikTok publik.'),
    ('55566', 'TikTok', 'tiktok', 'Video Likes', 'TikTok Video Likes - Hemat',
      6456, 8500, 120, 10000, 'link', 'Gunakan link video TikTok publik. Layanan tanpa refill.'),
    ('52748', 'TikTok', 'tiktok', 'Video Likes', 'TikTok Likes Indonesia - Refill 90 Hari',
      40500, 53000, 50, 4000, 'link', 'Gunakan link video TikTok publik. Refill mengikuti ketentuan penyedia.'),
    ('51123', 'TikTok', 'tiktok', 'Followers', 'TikTok Followers',
      22601, 29500, 100, 5000, 'username', 'Masukkan username TikTok publik tanpa @.'),
    ('36137', 'YouTube', 'youtube', 'Video Views', 'YouTube Video Views - Hemat',
      8327, 10900, 200, 10000, 'link', 'Gunakan link video YouTube publik. Layanan tanpa refill.'),
    ('50447', 'YouTube', 'youtube', 'Video Likes', 'YouTube Video Likes - Hemat',
      6836, 9000, 120, 10000, 'link', 'Gunakan link video YouTube publik. Layanan tanpa refill.'),
    ('28914', 'YouTube', 'youtube', 'Video Likes', 'YouTube Video Likes - Refill 365 Hari',
      20222, 26500, 100, 5000, 'link', 'Gunakan link video YouTube publik. Refill mengikuti ketentuan penyedia.'),
    ('54303', 'Facebook', 'facebook', 'Reels Views', 'Facebook Reels Views - Refill 30 Hari',
      1547, 2050, 500, 50000, 'link', 'Gunakan link Reel Facebook publik. Refill mengikuti ketentuan penyedia.'),
    ('48592', 'Facebook', 'facebook', 'Page Followers', 'Facebook Page Followers - Refill 90 Hari',
      7440, 10000, 100, 10000, 'link', 'Gunakan link halaman Facebook publik. Refill mengikuti ketentuan penyedia.'),
    ('55099', 'Telegram', 'telegram', 'Post Views', 'Telegram Post Views',
      48, 64, 16000, 100000, 'link', 'Gunakan link postingan terbaru di channel publik, misalnya https://t.me/namachannel/123.'),
    ('30770', 'Telegram', 'telegram', 'Channel & Group Members', 'Telegram Members - Refill 3 Hari',
      1771, 2350, 500, 10000, 'link', 'Gunakan link channel atau grup Telegram publik. Refill mengikuti ketentuan penyedia.'),
    ('28473', 'Telegram', 'telegram', 'Channel & Group Members', 'Telegram Members - Refill 30 Hari',
      5056, 6700, 500, 10000, 'link', 'Gunakan link channel atau grup Telegram publik. Refill mengikuti ketentuan penyedia.'),
    ('49356', 'Twitter', 'twitter', 'Post Likes', 'X (Twitter) Post Likes',
      20520, 27000, 100, 5000, 'link', 'Gunakan link postingan publik di X atau Twitter. Layanan tanpa refill.'),
    ('48515', 'Twitter', 'twitter', 'Followers', 'X (Twitter) Followers AS - Refill 30 Hari',
      20222, 26700, 100, 5000, 'link', 'Gunakan link profil publik di X atau Twitter. Refill mengikuti ketentuan penyedia.'),
    ('31568', 'Spotify', 'spotify', 'Artist Followers', 'Spotify Artist Followers',
      8661, 11500, 100, 10000, 'link', 'Gunakan link profil artis publik di Spotify, dengan format open.spotify.com/artist/ID. Layanan tanpa refill.')
)
insert into public.managed_products (
  id, provider, category, provider_code, supplier_code, product, product_slug, section,
  name, cost_price, price, description, active, fulfillment_mode, service_quantity,
  minimum_quantity, maximum_quantity, target_kind
)
select gen_random_uuid(), 'pusatpanelsmm', 'social', 'pusatpanel.' || sku || '-1000', 'pusatpanel.' || sku,
  product, slug, section, name, cost, price, description, true, 'vipayment', greatest(1000, min_qty),
  min_qty, max_qty, target_kind
from variants
on conflict (provider, category, provider_code) do nothing;

commit;
