begin;

do $$
declare
  email_user uuid := gen_random_uuid();
  google_user uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  today date := (now() at time zone 'Asia/Jakarta')::date;
  before_counts record;
  daily record;
  monthly record;
  customer record;
begin
  select * into before_counts from public.admin_customer_analytics('day');
  insert into auth.users (id, email, email_confirmed_at, created_at, raw_app_meta_data)
  values
    (email_user, 'email@example.test', now(), (today + time '00:15') at time zone 'Asia/Jakarta', '{"provider":"google"}'),
    (google_user, 'google@example.test', now(), (today - 1 + time '23:45') at time zone 'Asia/Jakarta', '{"provider":"google"}'),
    (other_user, 'other@example.test', null, now() - interval '2 years', '{}');
  insert into auth.identities (user_id, provider, created_at)
  values (email_user, 'email', now() - interval '2 hours'), (email_user, 'google', now() - interval '1 hour');
  update public.users set full_name = 'Pelanggan Uji' where id = email_user;

  select * into daily from public.admin_customer_analytics('day');
  select * into monthly from public.admin_customer_analytics('month');
  select * into customer from public.admin_customer_details(email_user);

  if daily.total <> before_counts.total + 3 or daily.email <> before_counts.email + 1
    or daily.google <> before_counts.google + 1 or daily.other <> before_counts.other + 1 then
    raise exception 'The registration distribution must count one original method per account';
  end if;
  if jsonb_array_length(daily.trend) <> 30 or jsonb_array_length(monthly.trend) <> 12
    or daily.trend->-1->>'date' is distinct from today::text
    or (daily.trend->-1->>'value')::int is distinct from (before_counts.trend->-1->>'value')::int + 1
    or (daily.trend->-2->>'value')::int is distinct from (before_counts.trend->-2->>'value')::int + 1 then
    raise exception 'The chart must include empty buckets and split registrations at midnight in Jakarta';
  end if;
  if customer.full_name is distinct from 'Pelanggan Uji' or customer.email is distinct from 'email@example.test'
    or customer.registration_method is distinct from 'email' then
    raise exception 'Customer detail did not return the authoritative account data';
  end if;
  if has_function_privilege('authenticated', 'public.admin_customer_details(uuid)', 'execute')
    or has_function_privilege('anon', 'public.admin_customer_analytics(text)', 'execute')
    or not has_function_privilege('service_role', 'public.admin_customer_details(uuid)', 'execute') then
    raise exception 'Customer data must only be exposed through the admin API';
  end if;
end;
$$;

rollback;
