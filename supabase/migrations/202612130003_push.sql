-- Registrations never appear through the Data API. One device can have
-- one active subscription, and only its signed-in owner can update it.
create table mn_private.push_devices(
  endpoint text primary key check(length(endpoint) between 15 and 2048 and endpoint like 'https://%'),
  owner uuid not null references auth.users(id) on delete cascade,
  keys jsonb not null,
  zone text not null,
  reminder time,
  budget boolean not null,
  last_day date,
  last_month text,
  last_level integer default 0 not null
);
create index mn_push_owner on mn_private.push_devices(owner);
create function public.mn_set_push(p_endpoint text, p_keys jsonb, p_zone text,
 p_reminder time, p_budget boolean) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null then raise exception 'Sign in required'; end if;
 if p_keys is null then
   delete from mn_private.push_devices where owner=me and endpoint=p_endpoint;
   return;
 end if;
 if coalesce(p_keys->>'auth','') !~ '^[a-zA-Z0-9_-]{22}$'
    or coalesce(p_keys->>'p256dh','') !~ '^[a-zA-Z0-9_-]{87}$'
    or not exists(select from pg_timezone_names where name=p_zone)
    or (p_reminder is null and not p_budget) then raise exception 'Invalid settings'; end if;
 perform pg_advisory_xact_lock(hashtext(me::text));
 if (select count(*) from mn_private.push_devices where owner=me and endpoint<>p_endpoint)>=5
 then raise exception 'Device limit reached'; end if;
 insert into mn_private.push_devices(endpoint,owner,keys,zone,reminder,budget)
 values(p_endpoint,me,jsonb_build_object('p256dh',p_keys->>'p256dh','auth',p_keys->>'auth'),p_zone,p_reminder,p_budget)
 on conflict(endpoint) do update set keys=excluded.keys,zone=excluded.zone,
 reminder=excluded.reminder,budget=excluded.budget where push_devices.owner=me;
 if not found then raise exception 'Subscription unavailable'; end if;
end;
$$;
revoke all on function public.mn_set_push(text,jsonb,text,time,boolean) from public,anon;
grant execute on function public.mn_set_push(text,jsonb,text,time,boolean) to authenticated;

-- A scheduled server request claims one notification per device per run.
-- Do not return amounts, account IDs or descriptions to the delivery function.
create function public.mn_due_push() returns table(destination text, credentials jsonb, kind text)
language plpgsql security definer set search_path='' as $$
declare
 d mn_private.push_devices;
 local_time timestamp;
 m text;
 level_now integer;
 delivered int:=0;
begin
 for d in select * from mn_private.push_devices order by endpoint for update skip locked loop
   local_time:=now() at time zone d.zone;
   m:=to_char(local_time,'YYYY-MM');
   kind:=null;
   if d.budget then
     select case when sum(e.amount)>=b.amount then 100 when sum(e.amount)>=b.amount*0.8 then 80 else 0 end
       into level_now from public.mn_budgets b join public.mn_entries e on e.owner=b.owner
       where b.owner=d.owner and b.month=m and e.kind='expense'
         and e.day>=date_trunc('month',local_time)::date
         and e.day<(date_trunc('month',local_time)+interval '1 month')::date group by b.amount;
     if level_now>(case when d.last_month=m then d.last_level else 0 end) then
       kind:='budget'||level_now;
       update mn_private.push_devices set last_month=m,last_level=level_now where endpoint=d.endpoint;
     end if;
   end if;
   if kind is null and d.reminder is not null and d.last_day is distinct from local_time::date
    and local_time::time>=d.reminder and local_time::time-d.reminder<interval '1 hour' then
     kind:='daily';
     update mn_private.push_devices set last_day=local_time::date where endpoint=d.endpoint;
   end if;
   if kind is not null then
     destination:=d.endpoint;credentials:=d.keys;return next;
     delivered:=delivered+1;
     exit when delivered>=50;
   end if;
 end loop;
end;
$$;
create function public.mn_expire_push(p_endpoint text) returns void language sql security definer
set search_path='' as $$ delete from mn_private.push_devices where endpoint=p_endpoint $$;
revoke all on function public.mn_due_push(), public.mn_expire_push(text) from public,anon,authenticated;
grant execute on function public.mn_due_push(), public.mn_expire_push(text) to service_role;
