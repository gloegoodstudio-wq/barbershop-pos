drop function if exists transaction_summary(timestamptz, timestamptz);

-- Create function
create or replace function transaction_summary(
  start_time timestamptz,
  end_time timestamptz
)

returns table (
  payment_method text,
  total_revenue numeric,
  transaction_count bigint
)

language sql
stable
as $$
  select
    coalesce(payment_method, 'cash') as payment_method,
    sum(total_amount)::numeric as total_revenue,
    count(id)::bigint as transaction_count
  from transactions
  where payment_status = 'completed'
    and created_at >= start_time
    and created_at <= end_time
  group by payment_method;
$$;

-- Optional: grant access (jika RLS aktif & perlu)
grant execute on function transaction_summary(timestamptz, timestamptz) to authenticated;
grant execute on function transaction_summary(timestamptz, timestamptz) to service_role;