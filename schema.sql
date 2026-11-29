-- ============================================================
-- Yankı · Supabase şeması
-- Supabase paneli → SQL Editor → New query → yapıştır → Run
-- ============================================================

-- 1) Tablolar ------------------------------------------------
create table if not exists public.rooms (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  max_users   int  not null default 6 check (max_users between 2 and 8),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references public.rooms(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  username    text not null default 'anonim',
  body        text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at  timestamptz not null default now()
);

create index if not exists messages_room_created_idx
  on public.messages (room_id, created_at desc);

-- 2) Mesajın yazarı ve adı sunucuda belirlenir (taklit edilemez) ----
create or replace function public.set_message_author()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.user_id  := auth.uid();
  new.username := coalesce(
    nullif(btrim(auth.jwt() -> 'user_metadata' ->> 'username'), ''),
    nullif(split_part(auth.jwt() ->> 'email', '@', 1), ''),
    'anonim'
  );
  return new;
end;
$$;

drop trigger if exists messages_author on public.messages;
create trigger messages_author
  before insert on public.messages
  for each row execute function public.set_message_author();

-- 3) Satır güvenliği: yalnızca giriş yapmış kullanıcılar -------
alter table public.rooms    enable row level security;
alter table public.messages enable row level security;

drop policy if exists "rooms_select"  on public.rooms;
drop policy if exists "rooms_insert"  on public.rooms;
drop policy if exists "rooms_delete"  on public.rooms;
drop policy if exists "msgs_select"   on public.messages;
drop policy if exists "msgs_insert"   on public.messages;

create policy "rooms_select" on public.rooms
  for select to authenticated using (true);

create policy "rooms_insert" on public.rooms
  for insert to authenticated with check (created_by = auth.uid());

-- Odayı yalnızca oluşturan silebilir
create policy "rooms_delete" on public.rooms
  for delete to authenticated using (created_by = auth.uid());

create policy "msgs_select" on public.messages
  for select to authenticated using (true);

create policy "msgs_insert" on public.messages
  for insert to authenticated with check (true);   -- user_id tetikleyici ile zorlanır

-- 4) Ses kanalları (Realtime) yalnızca giriş yapanlara açık -----
--    Uygulama kanalları "private" olarak açar; bu politikalar olmadan
--    kimse bağlanamaz, olduğunda yalnızca giriş yapanlar bağlanır.
drop policy if exists "yanki_realtime_read"  on realtime.messages;
drop policy if exists "yanki_realtime_write" on realtime.messages;

create policy "yanki_realtime_read" on realtime.messages
  for select to authenticated using (true);

create policy "yanki_realtime_write" on realtime.messages
  for insert to authenticated with check (true);

-- 5) Canlı güncellemeler (oda listesi ve yazılı sohbet) -----------
do $$ begin
  alter publication supabase_realtime add table public.rooms;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;

-- 6) Başlangıç odası -----------------------------------------------
insert into public.rooms (name)
select 'Genel'
where not exists (select 1 from public.rooms);
