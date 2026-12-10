begin;
do $$
declare version_before bigint; result jsonb;
  variant_id uuid := '9b35fd82-28b4-4d56-98d7-c31b7db2e001';
  payment_id uuid := '9b35fd82-28b4-4d56-98d7-c31b7db2e002';
  payload jsonb;
begin
  insert into public.managed_products(id,provider,provider_code,category,product,product_slug,name,price,active,fulfillment_mode)
    values(variant_id,'manual','AUDIT-SKU','tasks','Audit','audit','Original',10000,true,'manual');
  select version into version_before from public.catalog_versions where category='tasks';
  payload := jsonb_build_object('id',payment_id,'payment_mode','live','access_hash',repeat('1',64),'request_hash',repeat('2',64),
    'source','tasks','provider_code','managed.'||variant_id,'provider_service_code','AUDIT-SKU','product_name','Audit - Original',
    'target','Assignment','amount',10000,'method','BRIVA','guest_session_hash',repeat('3',64),'checkout_hash',repeat('4',64),
    'fulfillment_mode','manual','service_quantity',1,'customer_name','Audit','customer_email','audit@example.com','customer_phone','08123456789',
    'catalog_revision',version_before::text);
  update public.managed_products set price=15000 where id=variant_id;
  begin
    perform public.reserve_payment(payload);
    raise exception 'Stale catalog accepted';
  exception when sqlstate 'PT409' then null; end;
  if exists(select 1 from public.payments where id=payment_id) then raise exception 'Stale checkout wrote an invoice'; end if;
  select version into version_before from public.catalog_versions where category='tasks';
  payload := payload || jsonb_build_object('catalog_revision',version_before::text,'amount',15000);
  result := public.reserve_payment(payload);
  if not (result->>'claimed')::boolean then raise exception 'Fresh checkout rejected'; end if;
  update public.managed_products set price=25000,active=false,deleted_at=now() where id=variant_id;
  if (select amount from public.payments where id=payment_id) <> 15000 then raise exception 'Existing invoice amount changed'; end if;
  if (select product_name from public.live_transactions where id=payment_id) <> 'Audit - Original' then raise exception 'Existing fulfillment changed'; end if;
  if has_table_privilege('authenticated','public.catalog_versions','update') then raise exception 'Public revision write permitted'; end if;
end; $$;

do $$
declare
  variant_id uuid := gen_random_uuid();
  order_id uuid := gen_random_uuid();
  regular_order_id uuid := gen_random_uuid();
  guest_hash text := repeat('5', 64);
  rule_date timestamptz;
  saved public.premium_orders;
begin
  insert into public.managed_products(id, provider, provider_code, category, product, product_slug,
    name, price, active, fulfillment_mode)
  values(variant_id, 'manual', 'FLASH-APP-SKU', 'apps', 'App', 'flash-app', 'One Month', 10000, true, 'manual');
  insert into public.premium_product_rules(product_id, access_type, duration_days, guarantee_days, guarantee_terms)
  values(variant_id, 'private', 30, 15, 'Test guarantee scope') returning updated_at into rule_date;
  insert into public.catalog_promotions(category, item_code, sale_price, starts_at, ends_at, active)
  values('apps', 'managed.' || variant_id::text, 7000, now() - interval '1 hour', now() + interval '1 hour', true);

  begin
    perform public.reserve_premium_order(order_id, null, guest_hash, 'guest@example.test', null,
      variant_id, 6000, rule_date);
    raise exception 'Premium checkout accepted an incorrect promo price';
  exception when sqlstate 'PT409' then null; end;

  select * into strict saved from public.reserve_premium_order(order_id, null, guest_hash, 'guest@example.test', null,
    variant_id, 7000, rule_date, 'Pembeli Promo');
  if saved.amount <> 7000 or saved.status <> 'awaiting_qr' or saved.admin_customer_name is distinct from 'Pembeli Promo' then
    raise exception 'Premium promo reservation did not preserve the amount and customer name';
  end if;
  select * into strict saved from public.reserve_premium_order(order_id, null, guest_hash, 'guest@example.test', null,
    variant_id, 7000, rule_date, 'Pembeli Promo');
  if saved.id <> order_id or saved.amount <> 7000 then raise exception 'Premium promo retry changed the order'; end if;
  perform public.prepare_premium_order(order_id, null, guest_hash, 'qr');
  if not exists(select 1 from public.invoices where id = order_id and amount = 7000) then
    raise exception 'Premium invoice did not use the promo price';
  end if;

  update public.catalog_promotions set ends_at = now() - interval '1 minute'
  where category = 'apps' and item_code = 'managed.' || variant_id::text;
  begin
    perform public.reserve_premium_order(regular_order_id, null, guest_hash, 'guest@example.test', null,
      variant_id, 7000, rule_date);
    raise exception 'Premium checkout accepted an expired promo price';
  exception when sqlstate 'PT409' then null; end;
  if exists(select 1 from public.premium_orders where id = regular_order_id) then
    raise exception 'Expired promo created a premium order';
  end if;
  select * into strict saved from public.reserve_premium_order(regular_order_id, null, guest_hash, 'guest@example.test',
    null, variant_id, 10000, rule_date);
  if saved.amount <> 10000 or (select amount from public.premium_orders where id = order_id) <> 7000 then
    raise exception 'Premium checkout did not restore the regular price or changed an existing order';
  end if;
end; $$;
rollback;
