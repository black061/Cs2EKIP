-- ============================================================
-- Yankı · Özel mesajlar (Mesajlar sekmesi) ve sesli aramalar
-- Supabase > SQL Editor'de BİR KEZ çalıştır (admin.sql ve ban.sql'den SONRA). Tekrar çalıştırmak güvenli.
-- ============================================================

-- ---------- Özel mesajlar ----------
create table if not exists public.dms (
  id bigint generated always as identity primary key,
  sender uuid not null default auth.uid() references auth.users(id) on delete cascade,
  receiver uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  kind text not null default 'text' check (kind in ('text', 'call')),   -- call = arama kaydı (cevapsız / görüşme süresi)
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists dms_receiver_idx on public.dms (receiver, read_at);
create index if not exists dms_pair_idx on public.dms (sender, receiver, created_at desc);

alter table public.dms enable row level security;
drop policy if exists "dms: taraflar okur" on public.dms;
create policy "dms: taraflar okur" on public.dms for select to authenticated
  using (sender = auth.uid() or receiver = auth.uid());
drop policy if exists "dms: gönderen yazar" on public.dms;
create policy "dms: gönderen yazar" on public.dms for insert to authenticated
  with check (sender = auth.uid() and receiver <> auth.uid() and not public.is_banned());
-- Güncelleme/silme politikası yok; okundu işareti yalnızca aşağıdaki fonksiyonla.

create or replace function public.dm_mark_read(other uuid) returns void
language sql security definer set search_path = public as $$
  update public.dms set read_at = now()
  where receiver = auth.uid() and sender = other and read_at is null
$$;
grant execute on function public.dm_mark_read(uuid) to authenticated;

-- ---------- Aramalar ----------
create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  caller uuid not null default auth.uid() references auth.users(id) on delete cascade,
  callee uuid not null references auth.users(id) on delete cascade,
  status text not null default 'ringing'
    check (status in ('ringing', 'accepted', 'declined', 'missed', 'ended', 'busy', 'canceled')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz
);
create index if not exists calls_callee_idx on public.calls (callee, created_at desc);

alter table public.calls enable row level security;
drop policy if exists "calls: taraflar okur" on public.calls;
create policy "calls: taraflar okur" on public.calls for select to authenticated
  using (caller = auth.uid() or callee = auth.uid());
drop policy if exists "calls: arayan başlatır" on public.calls;
create policy "calls: arayan başlatır" on public.calls for insert to authenticated
  with check (caller = auth.uid() and callee <> auth.uid() and status = 'ringing' and not public.is_banned());
drop policy if exists "calls: taraflar günceller" on public.calls;
create policy "calls: taraflar günceller" on public.calls for update to authenticated
  using (caller = auth.uid() or callee = auth.uid())
  with check (caller = auth.uid() or callee = auth.uid());

-- WebRTC bağlantı mesajları (SDP / ICE)
create table if not exists public.call_signals (
  id bigint generated always as identity primary key,
  call_id uuid not null references public.calls(id) on delete cascade,
  from_uid uuid not null default auth.uid(),
  to_uid uuid not null,
  kind text not null check (kind in ('offer', 'answer', 'ice')),
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists call_signals_to_idx on public.call_signals (to_uid, id);

alter table public.call_signals enable row level security;
drop policy if exists "signals: taraflar okur" on public.call_signals;
create policy "signals: taraflar okur" on public.call_signals for select to authenticated
  using (from_uid = auth.uid() or to_uid = auth.uid());
drop policy if exists "signals: aramanın tarafı yazar" on public.call_signals;
create policy "signals: aramanın tarafı yazar" on public.call_signals for insert to authenticated
  with check (
    from_uid = auth.uid()
    and exists (select 1 from public.calls c
                where c.id = call_id
                  and ((c.caller = auth.uid() and c.callee = to_uid) or (c.callee = auth.uid() and c.caller = to_uid)))
  );
drop policy if exists "signals: gönderen siler" on public.call_signals;
create policy "signals: gönderen siler" on public.call_signals for delete to authenticated
  using (from_uid = auth.uid());

-- ---------- Realtime ----------
do $$ begin alter publication supabase_realtime add table public.dms; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.calls; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.call_signals; exception when duplicate_object then null; end $$;
