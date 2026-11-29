-- ============================================================
-- Yankı · Tek kullanımlık misafir davetleri (kayıt zorunlu değil)
-- Supabase > SQL Editor'de BİR KEZ çalıştır (admin.sql'den SONRA). Tekrar çalıştırmak güvenli.
-- Ayrıca: Supabase > Authentication > Sign In / Providers > "Allow anonymous sign-ins" AÇIK olmalı.
-- ============================================================

create table if not exists public.invites (
  token text primary key,
  room_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  used_by uuid
);
alter table public.invites enable row level security;
drop policy if exists "invites: sahibi okur" on public.invites;
create policy "invites: sahibi okur" on public.invites for select to authenticated
  using (created_by = auth.uid() or public.is_admin());
-- Doğrudan yazma yok; yalnızca aşağıdaki fonksiyonlarla.

create or replace function public.is_guest() returns boolean
language sql stable as $$ select coalesce((auth.jwt()->>'is_anonymous')::boolean, false) $$;

-- Davet oluştur: yalnızca kayıtlı (misafir olmayan), banlı olmayan üyeler
create or replace function public.create_invite(room uuid default null) returns text
language plpgsql security definer set search_path = public as $$
declare tok text;
begin
  if auth.uid() is null then raise exception 'Giriş gerekli'; end if;
  if public.is_guest() then raise exception 'Misafirler davet oluşturamaz'; end if;
  if public.is_banned() then raise exception 'Banlısın'; end if;
  tok := encode(extensions.gen_random_bytes(16), 'hex');
  insert into public.invites (token, room_id, created_by) values (tok, room, auth.uid());
  return tok;
end $$;

-- Daveti kullan (misafir girişinden hemen sonra çağrılır). Bir kez kullanılır;
-- aynı misafir sayfayı yenilerse tekrar sorun çıkmaz.
create or replace function public.redeem_invite(tok text, uname text) returns uuid
language plpgsql security definer set search_path = public as $$
declare inv public.invites; clean text := left(btrim(coalesce(uname, '')), 20);
begin
  if auth.uid() is null then raise exception 'Giriş gerekli'; end if;
  if char_length(clean) < 2 then raise exception 'Kullanıcı adı en az 2 karakter olmalı'; end if;
  select * into inv from public.invites where token = tok for update;
  if not found then raise exception 'Davet bağlantısı geçersiz'; end if;
  if inv.used_by is not null and inv.used_by <> auth.uid() then
    raise exception 'Bu davet bağlantısı daha önce kullanılmış';
  end if;
  if inv.used_by is null then
    update public.invites set used_by = auth.uid(), used_at = now() where token = tok;
  end if;
  update public.profiles set username = clean where id = auth.uid();
  return inv.room_id;
end $$;

grant execute on function public.create_invite(uuid) to authenticated;
grant execute on function public.redeem_invite(text, text) to authenticated;
