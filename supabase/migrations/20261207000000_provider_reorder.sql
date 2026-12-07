begin;

alter table public.live_transactions
  add column provider_failure_confirmed boolean not null default false,
  add column provider_reordered_at timestamptz,
  add column provider_original_reference text,
  add column provider_original_note text;

-- Keep both dispatches in the shared spending limits, including uncertain outcomes.
alter table public.fulfillment_spend_reservations
  add column dispatch_attempt smallint not null default 1 check(dispatch_attempt in (1,2)),
  drop constraint fulfillment_spend_reservations_pkey,
  add primary key(order_id,dispatch_attempt);

create or replace function public.claim_live_fulfillment(p_id uuid)
returns setof public.live_transactions language plpgsql security invoker set search_path='' as $$
declare lim public.fulfillment_limits; candidate public.live_transactions;
  hour_cost bigint; day_cost bigint; hour_orders bigint; cutoff timestamptz; attempt smallint;
begin
  -- Lock the singleton before reading totals: parallel workers cannot overspend.
  select * into lim from public.fulfillment_limits where id=true for update;
  if not found or lim.paused then return; end if;
  cutoff := clock_timestamp();
  select * into candidate from public.live_transactions where id=p_id for update;
  if not found or candidate.payment_status <> 'paid' or candidate.fulfillment_status <> 'ready'
    or candidate.payment_mode <> 'live' or candidate.fulfillment_mode <> 'vipayment'
    or candidate.review_required or candidate.payment_reference is null or length(candidate.payment_reference)=0
    or candidate.provider_reference is not null then return; end if;
  attempt := case when candidate.provider_reordered_at is not null then 2 else 1 end;
  if exists(select 1 from public.fulfillment_spend_reservations r where r.order_id=p_id and r.dispatch_attempt=attempt) then return; end if;
  if attempt=2 and exists(select 1 from public.support_conversations c
      where c.payment_id=p_id and c.kind='refund' and c.refund_status<>'rejected') then return; end if;
  select coalesce(sum(cost) filter(where reserved_at>cutoff-interval '1 hour'),0),
    coalesce(sum(cost),0),count(*) filter(where reserved_at>cutoff-interval '1 hour')
    into hour_cost,day_cost,hour_orders from public.fulfillment_spend_reservations
    where reserved_at>cutoff-interval '24 hours';
  if candidate.provider_cost is null or candidate.provider_cost<=0
    or candidate.provider_cost>lim.max_order_cost or hour_cost+candidate.provider_cost>lim.max_hour_cost
    or day_cost+candidate.provider_cost>lim.max_day_cost or hour_orders>=lim.max_hour_orders then
    update public.live_transactions set review_required=true,updated_at=clock_timestamp() where id=p_id;
    return;
  end if;
  insert into public.fulfillment_spend_reservations(order_id,dispatch_attempt,cost) values(p_id,attempt,candidate.provider_cost);
  return query update public.live_transactions set fulfillment_status='dispatching',updated_at=clock_timestamp()
    where id=p_id returning *;
end; $$;
revoke all on function public.claim_live_fulfillment(uuid) from public,anon,authenticated;
grant execute on function public.claim_live_fulfillment(uuid) to service_role;

create function public.admin_queue_provider_reorder(p_id uuid,p_actor uuid)
returns table(id uuid) language plpgsql security invoker set search_path='' as $$
declare payment public.payments; delivery public.live_transactions;
begin
  -- Same lock order as refund requests and payment projection.
  select * into payment from public.payments p where p.id=p_id for update;
  if not found or payment.status<>'paid' or payment.payment_mode<>'live' or payment.archived_at is not null then return; end if;
  select * into delivery from public.live_transactions t where t.id=p_id for update;
  if not found or p_actor is null or delivery.payment_status<>'paid' or delivery.payment_mode<>'live'
    or delivery.fulfillment_mode<>'vipayment' or delivery.fulfillment_status<>'failed'
    or delivery.review_required or delivery.provider_reordered_at is not null
    or nullif(delivery.payment_reference,'') is null or coalesce(delivery.provider_cost,0)<=0
    or not (delivery.provider_failure_confirmed or (delivery.category in ('game','prepaid','apps') and delivery.provider_reference is not null))
    or exists(select 1 from public.support_conversations c
      where c.payment_id=p_id and c.kind='refund' and c.refund_status<>'rejected') then return; end if;

  update public.live_transactions t set
    fulfillment_status='ready',
    provider_original_reference=delivery.provider_reference,
    provider_original_note=delivery.provider_note,
    provider_reference=null,
    provider_note='Reorder dimasukkan ke antrean oleh admin.',
    provider_failure_confirmed=false,
    provider_reordered_at=clock_timestamp(),
    updated_at=clock_timestamp()
  where t.id=p_id;
  insert into public.admin_audit_log(actor_id,action,target) values(p_actor,'order.provider_reorder',p_id::text);
  return query select p_id;
end; $$;
revoke all on function public.admin_queue_provider_reorder(uuid,uuid) from public,anon,authenticated;
grant execute on function public.admin_queue_provider_reorder(uuid,uuid) to service_role;

create or replace view public.admin_transaction_records with (security_invoker = true) as
select coalesce(p.id,t.id)::text as id,
  coalesce(p.invoice_number,t.invoice_number) as invoice_number,
  coalesce(p.created_at,t.created_at) as created_at,
  coalesce(t.updated_at,p.updated_at) as updated_at,
  coalesce(p.source,t.category) as category,
  coalesce(p.product_name,t.product_name) as product_name,
  coalesce(t.provider_code,p.provider_code) as provider_code,
  coalesce(p.target,t.target) as target,
  coalesce(p.target_zone,t.target_zone) as target_zone,
  coalesce(p.amount,t.amount) as amount,
  coalesce(p.method,t.payment_method) as payment_method,
  coalesce(p.reference,t.payment_reference) as payment_reference,
  coalesce(p.status,t.payment_status) as payment_status,
  coalesce(s.workflow_status,t.fulfillment_status,'not_ready') as fulfillment_status,
  t.provider_reference,t.provider_note,
  coalesce(p.payment_mode,t.payment_mode) as payment_mode,
  coalesce(t.review_required,p.review_required,false) as review_required,
  coalesce(t.fulfillment_mode,p.fulfillment_mode) as fulfillment_mode,
  coalesce(p.service_quantity,t.service_quantity) as service_quantity,
  coalesce(p.customer_name,t.customer_name) as customer_name,
  coalesce(p.customer_email,t.customer_email) as customer_email,
  coalesce(p.customer_phone,t.customer_phone) as customer_phone,
  case when s.payment_id is not null then 'task' end as manual_kind,
  'checkout'::text as source,
  coalesce(p.cost_price,p.provider_cost,t.provider_cost,managed.cost_price,legacy.cost_price) as accounting_cost,
  (p.status='paid' and t.payment_status='paid' and not t.review_required and t.fulfillment_mode='vipayment'
    and t.fulfillment_status='failed' and t.provider_reordered_at is null
    and (t.provider_failure_confirmed or (t.category in ('game','prepaid','apps') and t.provider_reference is not null))
    and not exists(select 1 from public.support_conversations c
      where c.payment_id=t.id and c.kind='refund' and c.refund_status<>'rejected')) as provider_can_reorder,
  t.provider_reordered_at
from public.payments p
full join public.live_transactions t on t.id=p.id
left join public.task_order_specs s on s.payment_id=p.id
left join public.managed_products managed on managed.category=p.source
  and managed.id=case when p.provider_code ~ '^managed\.[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
    then substring(p.provider_code from 9)::uuid end
left join public.managed_products legacy on legacy.category=coalesce(p.source,t.category)
  and legacy.provider='vipayment' and legacy.provider_code=coalesce(p.provider_code,t.provider_code)
  and managed.id is null
where coalesce(p.payment_mode,t.payment_mode)='live' and p.archived_at is null
union all
select o.id::text,o.invoice_number,o.created_at,o.updated_at,'apps',o.product_name,'premium',
  'Aplikasi premium',null,o.amount,'QRIS',null,
  case when o.status in ('paid','delivered','closed') then 'paid'
       when o.status='cancelled' then 'cancelled' else 'pending' end,
  case when o.status in ('delivered','closed') then 'completed'
       when o.status='paid' then 'ready'
       when o.status='proof_submitted' then 'manual_review'
       else o.status end,
  null,null,o.payment_mode,o.status='proof_submitted','manual',1,o.admin_customer_name,o.customer_email,o.customer_phone,
  'premium','premium',coalesce(snapshot.cost_price,premium.cost_price),false,null::timestamptz
from public.premium_orders o
left join public.premium_order_costs snapshot on snapshot.order_id=o.id
left join public.managed_products premium on premium.id=o.product_id
where o.payment_mode='live' and o.archived_at is null
union all
select 'historical-'||h.id,null,h.sale_date::timestamp at time zone 'Asia/Jakarta',null,'apps',
  h.product_name,'QRIS',h.variant_description,null,h.amount,upper(h.payment_method),null,
  'paid','historical',null,null,'live',false,null,h.quantity,null,null,null,
  null,'historical',matched.cost_price * h.quantity,false,null::timestamptz
from public.historical_sales h
left join lateral (
  select min(m.cost_price) as cost_price
  from public.managed_products m
  where m.category='apps' and m.deleted_at is null
    and lower(btrim(m.product))=lower(btrim(h.product_name))
    and btrim(regexp_replace(lower(m.name),'[^[:alnum:]]+',' ','g')) =
        btrim(regexp_replace(lower(h.variant_description),'[^[:alnum:]]+',' ','g'))
  having count(*)=1
) matched on true;

notify pgrst, 'reload schema';
commit;
