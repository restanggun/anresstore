begin;

-- Reuse the name field already shown on premium invoices and in the admin order list.
-- Keep the original signatures available to older checkout clients.
create function public.reserve_premium_order(
  p_id uuid, p_user uuid, p_guest_hash text, p_email text, p_phone text,
  p_product uuid, p_amount bigint, p_rule_updated_at timestamptz, p_customer_name text
)
returns setof public.premium_orders
language plpgsql security invoker set search_path = '' as $$
declare saved public.premium_orders;
begin
  select * into strict saved from public.reserve_premium_order(
    p_id, p_user, p_guest_hash, p_email, p_phone, p_product, p_amount, p_rule_updated_at
  );
  update public.premium_orders
  set admin_customer_name = nullif(btrim(p_customer_name), '')
  where id = saved.id and admin_customer_name is null and archived_at is null;
  return query select * from public.premium_orders where id = saved.id;
end;
$$;

create function public.reserve_premium_voucher(
  p_voucher jsonb, p_id uuid, p_user uuid, p_guest_hash text, p_email text,
  p_phone text, p_product uuid, p_base_amount integer, p_expected_amount integer,
  p_rule_updated_at timestamptz, p_catalog_revision bigint, p_promoted boolean, p_customer_name text
)
returns setof public.premium_orders
language plpgsql security invoker set search_path = '' as $$
declare saved public.premium_orders;
begin
  select * into strict saved from public.reserve_premium_voucher(
    p_voucher, p_id, p_user, p_guest_hash, p_email, p_phone, p_product,
    p_base_amount, p_expected_amount, p_rule_updated_at, p_catalog_revision, p_promoted
  );
  update public.premium_orders
  set admin_customer_name = nullif(btrim(p_customer_name), '')
  where id = saved.id and admin_customer_name is null and archived_at is null;
  return query select * from public.premium_orders where id = saved.id;
end;
$$;

revoke all on function
  public.reserve_premium_order(uuid, uuid, text, text, text, uuid, bigint, timestamptz, text),
  public.reserve_premium_voucher(jsonb, uuid, uuid, text, text, text, uuid, integer, integer, timestamptz, bigint, boolean, text)
from public, anon, authenticated;

grant execute on function
  public.reserve_premium_order(uuid, uuid, text, text, text, uuid, bigint, timestamptz, text),
  public.reserve_premium_voucher(jsonb, uuid, uuid, text, text, text, uuid, integer, integer, timestamptz, bigint, boolean, text)
to service_role;

notify pgrst, 'reload schema';
commit;
