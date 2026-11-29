-- Özel mesaj (DM). Supabase > SQL Editor'de BİR KEZ çalıştır.
create table if not exists public.dm_messages (
  id bigint generated always as identity primary key,
  sender_uid uuid not null default auth.uid(),
  recipient_uid uuid not null,
  sender_name text,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists dm_messages_recipient_idx on public.dm_messages (recipient_uid, created_at desc);
create index if not exists dm_messages_sender_idx on public.dm_messages (sender_uid, created_at desc);

create or replace function public.dm_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.sender_uid := auth.uid();
  select p.username into new.sender_name from public.profiles p where p.id = auth.uid();
  return new;
end $$;
drop trigger if exists dm_before_insert on public.dm_messages;
create trigger dm_before_insert before insert on public.dm_messages
  for each row execute function public.dm_before_insert();

alter table public.dm_messages enable row level security;
drop policy if exists "dm: taraflar okur" on public.dm_messages;
create policy "dm: taraflar okur" on public.dm_messages for select to authenticated
  using (sender_uid = auth.uid() or recipient_uid = auth.uid());
drop policy if exists "dm: gönderen yazar" on public.dm_messages;
create policy "dm: gönderen yazar" on public.dm_messages for insert to authenticated
  with check (sender_uid = auth.uid() and recipient_uid <> auth.uid() and not public.is_banned());

do $$ begin alter publication supabase_realtime add table public.dm_messages; exception when duplicate_object then null; end $$;
