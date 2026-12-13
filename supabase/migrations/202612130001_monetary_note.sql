-- Apply only in a dedicated personal Supabase project.
create table public.mn_entries (
  owner uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  revision uuid not null default gen_random_uuid(),
  day date not null,
  kind text not null check (kind in ('expense','income')),
  description text not null check (length(trim(description)) between 1 and 1000),
  category text not null check (length(trim(category)) between 1 and 120),
  amount numeric(15,2) not null check (amount > 0 and amount <= 9999999999999),
  created bigint not null,
  photo_path text,
  primary key (owner,id),
  check (photo_path is null or (kind='expense' and photo_path ~ ('^' || owner::text || '/[0-9a-f-]{36}[.]jpg$')))
);
create index mn_order on public.mn_entries(owner, day desc, created desc, id);

create table public.mn_budgets (
  owner uuid not null references auth.users(id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  amount numeric(15,2) not null check (amount > 0 and amount <= 9999999999999),
  primary key (owner,month)
);

alter table public.mn_entries enable row level security;
alter table public.mn_budgets enable row level security;
revoke all on public.mn_entries, public.mn_budgets from public, anon, authenticated;
grant select,insert,update,delete on public.mn_entries, public.mn_budgets to authenticated;
create policy own_entries on public.mn_entries for all to authenticated
 using (owner=(select auth.uid())) with check (owner=(select auth.uid()));
create policy own_budgets on public.mn_budgets for all to authenticated
 using (owner=(select auth.uid())) with check (owner=(select auth.uid()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('mn-receipts','mn-receipts',false,5242880,array['image/jpeg']);
create policy mn_read on storage.objects for select to authenticated
 using (bucket_id='mn-receipts' and split_part(name,'/',1)=(select auth.uid())::text);
create policy mn_add on storage.objects for insert to authenticated
 with check (bucket_id='mn-receipts' and split_part(name,'/',1)=(select auth.uid())::text);
create policy mn_remove on storage.objects for delete to authenticated
 using (bucket_id='mn-receipts' and split_part(name,'/',1)=(select auth.uid())::text);
