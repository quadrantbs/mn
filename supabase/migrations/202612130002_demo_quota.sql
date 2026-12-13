-- Only the assistant function may reserve capacity. No prompts or ledger data.
create schema if not exists mn_private;
revoke all on schema mn_private from public, anon, authenticated;
create table mn_private.demo_calls (
  at_time timestamptz not null,
  owner uuid not null,
  question boolean not null
);
create index mn_demo_time on mn_private.demo_calls(at_time);

create function public.mn_claim_demo(p_owner uuid, p_first boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t timestamptz;
  personal timestamptz;
  shared timestamptz;
  next_day timestamptz;
  used int;
  minute_start timestamptz;
  blocked text;
  until_time timestamptz;
begin
  if p_owner is null or p_first is null then raise exception 'Invalid reservation'; end if;
  -- One lock for both counters across all Edge Function instances.
  perform pg_catalog.pg_advisory_xact_lock(721946003);
  t := clock_timestamp();
  personal := date_trunc('day', t at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta';
  shared := date_trunc('day', t at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles';
  next_day := personal + interval '24 hours';
  delete from mn_private.demo_calls where at_time < t - interval '48 hours';
  select count(*) into used from mn_private.demo_calls where owner=p_owner and question and at_time>=personal;
  if p_first and used>=5 then
    blocked := 'account'; until_time := next_day;
  elsif (select count(*) from mn_private.demo_calls where at_time>=shared)>=450 then
    blocked := 'project';
    until_time := ((shared at time zone 'America/Los_Angeles') + interval '1 day') at time zone 'America/Los_Angeles';
  else
    select min(at_time) into minute_start from mn_private.demo_calls
      where at_time>t-interval '60 seconds' having count(*)>=15;
    if minute_start is not null then
      blocked := 'minute'; until_time := minute_start + interval '60 seconds';
    end if;
  end if;
  if blocked is null then
    insert into mn_private.demo_calls values(t,p_owner,p_first);
    if p_first then used := used+1; end if;
  end if;
  return jsonb_build_object('limited',blocked,'remaining',greatest(5-used,0),'resetAt',next_day,
    'retryAfter',case when blocked is not null then greatest(1,ceil(extract(epoch from until_time-t))) end);
end;
$$;
revoke all on function public.mn_claim_demo(uuid,boolean) from public, anon, authenticated;
grant execute on function public.mn_claim_demo(uuid,boolean) to service_role;
