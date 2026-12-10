begin;

create or replace function public.reserve_premium_order(
  p_id uuid, p_user uuid, p_guest_hash text, p_email text, p_phone text,
  p_product uuid, p_amount bigint, p_rule_updated_at timestamptz
)
returns setof public.premium_orders
language plpgsql security invoker set search_path = '' as $$
declare
  item public.managed_products;
  rule public.premium_product_rules;
  current_order public.premium_orders;
  checkout_at timestamptz;
  sale_price bigint;
  checkout_amount bigint;
begin
  if (p_user is null and (p_guest_hash is null or p_guest_hash !~ '^[a-f0-9]{64}$'))
    or (p_user is not null and p_guest_hash is not null)
    or p_email is null or p_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or char_length(p_email) > 254
    or (p_phone is not null and p_phone !~ '^\+?[0-9]{8,15}$') then
    raise exception 'Customer contact invalid' using errcode = 'PT400';
  end if;

  select * into item from public.managed_products
  where id = p_product and category = 'apps' and provider = 'manual' and active and deleted_at is null for share;
  select * into rule from public.premium_product_rules where product_id = p_product for share;

  -- Promotion writes lock the same catalog version before changing the offer.
  perform 1 from public.catalog_versions where category = 'apps' for share;
  checkout_at := clock_timestamp();
  select promo.sale_price into sale_price from public.catalog_promotions promo
  where promo.category = 'apps' and promo.item_code = 'managed.' || p_product::text and promo.active
    and promo.starts_at <= checkout_at and checkout_at < promo.ends_at
    and promo.sale_price < item.price;
  checkout_amount := coalesce(sale_price, item.price);

  if item.id is null or rule.product_id is null or checkout_amount is distinct from p_amount
    or rule.updated_at is distinct from p_rule_updated_at then
    raise exception 'Premium product unavailable or terms changed' using errcode = 'PT409';
  end if;

  insert into public.premium_orders(id, user_id, guest_session_hash, customer_email, customer_phone,
    product_id, product_name, access_type, duration_days, guarantee_days, guarantee_terms, amount)
  values(p_id, p_user, p_guest_hash, lower(btrim(p_email)), p_phone, p_product, item.product || ' - ' || item.name,
    rule.access_type, rule.duration_days, rule.guarantee_days, rule.guarantee_terms, checkout_amount)
  on conflict(id) do nothing;

  select * into current_order from public.premium_orders where id = p_id;
  if current_order.user_id is distinct from p_user or current_order.guest_session_hash is distinct from p_guest_hash
    or current_order.product_id <> p_product or current_order.amount <> p_amount then
    raise exception 'Premium order conflict' using errcode = 'PT409';
  end if;
  return next current_order;
end;
$$;

notify pgrst, 'reload schema';
commit;
