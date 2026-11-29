-- ============================================================
-- Yankı · Roller, yetkiler, ban/atma, şifreli admin paneli
-- Supabase > SQL Editor'de BİR KEZ çalıştır (tekrar çalıştırmak güvenli).
--
-- Bu dosyada şifre YOK; GitHub'a güvenle yüklenebilir.
-- Çalıştırdıktan sonra, SQL Editor'de AYRI bir sorgu olarak (dosyaya yazma, GitHub'a koyma):
--
--   1) Admin panel şifreni belirle (en az 8 karakter):
--      insert into public.admin_secret (id, hash)
--      values (1, extensions.crypt('BURAYA-KENDI-SIFREN', extensions.gen_salt('bf')))
--      on conflict (id) do update set hash = excluded.hash;
--
--   2) Kendini admin yap:
--      update public.profiles set is_admin = true where email = 'senin@postan.com';
--
-- Şifre belirlenmediyse panel kimseye açılmaz.
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- Roller ----------
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  color text not null default '#8A7CFF',
  perms text[] not null default '{}',
  position int not null default 0,          -- büyük = daha yetkili
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

-- Yetkiler: share (ekran paylaş), kick (odadan at), mute (sustur),
--           ban (banla), delete_messages (mesaj sil), manage_rooms (oda sil)
insert into public.roles (name, color, perms, position, is_default) values
  ('Üye',       '#A097CF', '{share}', 0, true),
  ('Moderatör', '#5EE6C8', '{share,kick,mute,delete_messages}', 50, false),
  ('Yönetici',  '#FFC247', '{share,kick,mute,ban,delete_messages,manage_rooms}', 90, false)
on conflict (name) do nothing;

-- ---------- Profiller ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text,
  email text,
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists is_admin boolean not null default false;
alter table public.profiles add column if not exists banned boolean not null default false;
alter table public.profiles add column if not exists ban_reason text;
alter table public.profiles add column if not exists role_id uuid references public.roles(id) on delete set null;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username, email, role_id)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
          new.email,
          (select id from public.roles where is_default limit 1))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Mevcut kullanıcıları doldur
insert into public.profiles (id, username, email, role_id)
select u.id, coalesce(u.raw_user_meta_data->>'username', split_part(u.email, '@', 1)), u.email,
       (select id from public.roles where is_default limit 1)
from auth.users u
on conflict (id) do nothing;
update public.profiles set role_id = (select id from public.roles where is_default limit 1) where role_id is null;

-- ---------- Yardımcı fonksiyonlar ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_banned() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select banned from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.my_position() returns int
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() then 1000
    else coalesce((select r.position from public.profiles p join public.roles r on r.id = p.role_id where p.id = auth.uid()), 0) end
$$;

create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select pr.is_admin or (not pr.banned and exists (select 1 from public.roles r where r.id = pr.role_id and p = any(r.perms)))
     from public.profiles pr where pr.id = auth.uid()), false)
$$;

-- ---------- Admin panel şifresi (sunucuda doğrulanır) ----------
create table if not exists public.admin_secret (
  id int primary key check (id = 1),
  hash text not null
);
alter table public.admin_secret enable row level security;   -- politika yok = kimse doğrudan okuyamaz
-- (Şifre burada belirlenmez; dosyanın başındaki talimata bak.)

create table if not exists public.admin_unlocks (
  uid uuid primary key references auth.users(id) on delete cascade,
  until timestamptz not null
);
alter table public.admin_unlocks enable row level security;

create or replace function public.is_admin_unlocked() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() and exists (select 1 from public.admin_unlocks where uid = auth.uid() and until > now())
$$;

create or replace function public.admin_unlock(pw text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare ok boolean;
begin
  if auth.uid() is null or not public.is_admin() then return false; end if;
  select hash = crypt(pw, hash) into ok from public.admin_secret where id = 1;
  if coalesce(ok, false) then
    insert into public.admin_unlocks (uid, until) values (auth.uid(), now() + interval '2 hours')
    on conflict (uid) do update set until = excluded.until;
    return true;
  end if;
  perform pg_sleep(1.5);   -- deneme-yanılmayı yavaşlat
  return false;
end $$;

create or replace function public.admin_lock() returns void
language sql security definer set search_path = public as $$
  delete from public.admin_unlocks where uid = auth.uid()
$$;

create or replace function public.admin_set_password(old_pw text, new_pw text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare ok boolean;
begin
  if not public.is_admin_unlocked() then raise exception 'Önce admin şifresiyle giriş yap'; end if;
  if length(coalesce(new_pw, '')) < 8 then raise exception 'Yeni şifre en az 8 karakter olmalı'; end if;
  select hash = crypt(old_pw, hash) into ok from public.admin_secret where id = 1;
  if not coalesce(ok, false) then perform pg_sleep(1.5); return false; end if;
  update public.admin_secret set hash = crypt(new_pw, gen_salt('bf')) where id = 1;
  return true;
end $$;

-- ---------- Site ayarları ----------
create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null
);
insert into public.site_settings (key, value) values
  ('noise_default', '80'),        -- yeni kullanıcılar için varsayılan gürültü engelleme (0-100)
  ('max_share_res', '1080'),      -- en yüksek ekran paylaşım çözünürlüğü: 480 / 720 / 1080
  ('share_enabled', 'true')       -- false = kimse ekran paylaşamaz (admin hariç)
on conflict (key) do nothing;

-- ---------- Moderasyon olayları (atma / susturma / ban) ----------
create table if not exists public.admin_actions (
  id bigint generated always as identity primary key,
  target_uid uuid not null,
  action text not null check (action in ('kick','mute','unmute','ban','unban')),
  room_id uuid,
  reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create or replace function public.mod_action(target uuid, act text, room uuid default null, reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare t_admin boolean; t_pos int;
begin
  if auth.uid() is null then raise exception 'Giriş gerekli'; end if;
  if target = auth.uid() then raise exception 'Bunu kendine uygulayamazsın'; end if;
  if act not in ('kick','mute','unmute','ban','unban') then raise exception 'Geçersiz işlem'; end if;
  if not public.has_perm(case act when 'unmute' then 'mute' when 'unban' then 'ban' else act end) then
    raise exception 'Bu işlem için yetkin yok';
  end if;
  select coalesce(p.is_admin, false), coalesce(r.position, 0) into t_admin, t_pos
  from public.profiles p left join public.roles r on r.id = p.role_id where p.id = target;
  if not found then raise exception 'Üye bulunamadı'; end if;
  if t_admin then raise exception 'Yöneticiye bu işlem uygulanamaz'; end if;
  if not public.is_admin() and t_pos >= public.my_position() then
    raise exception 'Rolü seninkine eşit ya da yüksek birine bunu yapamazsın';
  end if;
  if act in ('ban','unban') then
    update public.profiles set banned = (act = 'ban'), ban_reason = case when act = 'ban' then reason end where id = target;
  end if;
  insert into public.admin_actions (target_uid, action, room_id, reason) values (target, act, room, reason);
end $$;

-- Rol atama: yalnızca şifreyle açılmış admin
create or replace function public.set_member_role(target uuid, new_role uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin_unlocked() then raise exception 'Önce admin şifresiyle giriş yap'; end if;
  update public.profiles set role_id = new_role where id = target;
end $$;

-- ---------- Satır güvenliği (RLS) ----------
-- profiles: eski politikaları temizle (kullanıcının kendini admin yapmasını engellemek için)
do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'profiles' loop
    execute format('drop policy %I on public.profiles', p.policyname);
  end loop;
end $$;
alter table public.profiles enable row level security;
create policy "profiles: kendi satırını oku" on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin_unlocked());
create policy "profiles: admin günceller" on public.profiles for update to authenticated using (public.is_admin_unlocked()) with check (public.is_admin_unlocked());

-- Başkalarının yalnızca ad / rol bilgisi (e-posta yok)
create or replace view public.public_profiles as
  select p.id, p.username, p.role_id, p.banned from public.profiles p;
grant select on public.public_profiles to authenticated;

alter table public.roles enable row level security;
drop policy if exists "roles: herkes okur" on public.roles;
drop policy if exists "roles: admin yazar" on public.roles;
create policy "roles: herkes okur" on public.roles for select to authenticated using (true);
create policy "roles: admin yazar" on public.roles for all to authenticated using (public.is_admin_unlocked()) with check (public.is_admin_unlocked());

alter table public.site_settings enable row level security;
drop policy if exists "settings: herkes okur" on public.site_settings;
drop policy if exists "settings: admin yazar" on public.site_settings;
create policy "settings: herkes okur" on public.site_settings for select to authenticated using (true);
create policy "settings: admin yazar" on public.site_settings for all to authenticated using (public.is_admin_unlocked()) with check (public.is_admin_unlocked());

alter table public.admin_actions enable row level security;
drop policy if exists "actions: hedef ya da admin okur" on public.admin_actions;
create policy "actions: hedef ya da admin okur" on public.admin_actions for select to authenticated
  using (target_uid = auth.uid() or public.is_admin_unlocked());

-- Mesaj ve oda yönetimi (mevcut politikalara EK olarak)
drop policy if exists "messages: yetkili siler" on public.messages;
create policy "messages: yetkili siler" on public.messages for delete to authenticated using (public.has_perm('delete_messages'));
drop policy if exists "rooms: yetkili siler" on public.rooms;
create policy "rooms: yetkili siler" on public.rooms for delete to authenticated using (public.has_perm('manage_rooms'));

-- Banlı kullanıcı mesaj yazamaz, oda açamaz (kısıtlayıcı politika)
drop policy if exists "messages: banlı yazamaz" on public.messages;
create policy "messages: banlı yazamaz" on public.messages as restrictive for insert to authenticated with check (not public.is_banned());
drop policy if exists "rooms: banlı açamaz" on public.rooms;
create policy "rooms: banlı açamaz" on public.rooms as restrictive for insert to authenticated with check (not public.is_banned());

-- ---------- Realtime ----------
do $$ begin alter publication supabase_realtime add table public.admin_actions; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.site_settings; exception when duplicate_object then null; end $$;
