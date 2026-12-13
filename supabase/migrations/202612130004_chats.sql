-- Session transcripts and separate context summaries belong to the signed-in user.
create table public.mn_chats (
  owner uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  title text not null check (length(title) between 1 and 96),
  updated bigint not null check (updated > 0),
  revision integer not null check (revision > 0),
  turns jsonb not null check (jsonb_typeof(turns) = 'array' and jsonb_array_length(turns) > 0),
  memory jsonb not null check (jsonb_typeof(memory) = 'object'),
  primary key (owner, id)
);
create index mn_chats_recent on public.mn_chats (owner, updated desc, id);
alter table public.mn_chats enable row level security;
revoke all on public.mn_chats from public, anon, authenticated;
grant select, insert, update, delete on public.mn_chats to authenticated;
create policy own_chats on public.mn_chats for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
