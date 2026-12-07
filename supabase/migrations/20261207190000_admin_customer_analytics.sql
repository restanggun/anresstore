begin;

create function public.customer_registration_method(p_user uuid, p_provider text)
returns text
language sql stable set search_path = '' as $$
  select case coalesce((
    select identity.provider
    from auth.identities identity
    where identity.user_id = p_user
    order by identity.created_at asc nulls last,
      (identity.provider = p_provider) desc nulls last, identity.provider
    limit 1
  ), p_provider)
    when 'email' then 'email'
    when 'google' then 'google'
    else 'other'
  end;
$$;

create function public.admin_customer_analytics(p_period text)
returns table (total bigint, email bigint, google bigint, other bigint, trend jsonb)
language sql stable security definer set search_path = '' as $$
  with bounds as (
    select date_trunc(p_period, now() at time zone 'Asia/Jakarta') as last_bucket,
      case p_period when 'month' then interval '1 month' else interval '1 day' end as step,
      case p_period when 'month' then interval '11 months' else interval '29 days' end as lookback
    where p_period in ('day', 'month')
  ), registrations as materialized (
    select account.created_at at time zone 'Asia/Jakarta' as registered_at,
      public.customer_registration_method(account.id, account.raw_app_meta_data->>'provider') as method
    from auth.users account
  ), series as (
    select generate_series(last_bucket - lookback, last_bucket, step) as bucket
    from bounds
  ), bucket_counts as (
    select date_trunc(p_period, registered_at) as bucket, count(*) as value
    from registrations cross join bounds
    where registered_at >= last_bucket - lookback and registered_at < last_bucket + step
    group by 1
  )
  select count(*), count(*) filter (where method = 'email'),
    count(*) filter (where method = 'google'), count(*) filter (where method = 'other'),
    coalesce((
      select jsonb_agg(jsonb_build_object('date', series.bucket::date, 'value', coalesce(bucket_counts.value, 0))
        order by series.bucket)
      from series left join bucket_counts using (bucket)
    ), '[]'::jsonb)
  from registrations;
$$;

create function public.admin_customer_details(p_id uuid)
returns table (
  id uuid, full_name text, email text, email_confirmed_at timestamptz,
  registered_at timestamptz, updated_at timestamptz, registration_method text
)
language sql stable security definer set search_path = '' as $$
  select account.id, profile.full_name, account.email, account.email_confirmed_at,
    account.created_at, profile.updated_at,
    public.customer_registration_method(account.id, account.raw_app_meta_data->>'provider')
  from auth.users account
  join public.users profile on profile.id = account.id
  where account.id = p_id;
$$;

revoke all on function public.customer_registration_method(uuid, text),
  public.admin_customer_analytics(text), public.admin_customer_details(uuid)
from public, anon, authenticated;
grant execute on function public.admin_customer_analytics(text), public.admin_customer_details(uuid)
to service_role;

notify pgrst, 'reload schema';
commit;
