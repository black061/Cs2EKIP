-- ============================================================
-- Yankı · Süreli / süresiz ban
-- Supabase > SQL Editor'de BİR KEZ çalıştır (admin.sql'den SONRA). Tekrar çalıştırmak güvenli.
-- ban_until boşsa ban süresizdir; doluysa o tarihte kendiliğinden biter.
-- ============================================================

alter table public.profiles add column if not exists ban_until timestamptz;
alter table public.admin_actions add column if not exists until_at timestamptz;

-- Süresi dolan ban "yok" sayılır
create or replace function public.is_banned() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select banned and (ban_until is null or ban_until > now()) from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select pr.is_admin or (not (pr.banned and (pr.ban_until is null or pr.ban_until > now()))
            and exists (select 1 from public.roles r where r.id = pr.role_id and p = any(r.perms)))
     from public.profiles pr where pr.id = auth.uid()), false)
$$;

-- Giriş yapan kişinin süresi dolmuş banını temizler (uygulama açılışta çağırır)
create or replace function public.refresh_my_ban() returns void
language sql security definer set search_path = public as $$
  update public.profiles set banned = false, ban_until = null, ban_reason = null
  where id = auth.uid() and banned and ban_until is not null and ban_until <= now()
$$;
grant execute on function public.refresh_my_ban() to authenticated;

-- Kullanıcıyı başka odaya taşıma ("move") işlemine izin ver
alter table public.admin_actions drop constraint if exists admin_actions_action_check;
alter table public.admin_actions add constraint admin_actions_action_check
  check (action in ('kick','mute','unmute','ban','unban','move'));

-- mod_action: yeni "until_at" parametresi (ban süresi)
drop function if exists public.mod_action(uuid, text, uuid, text);
create or replace function public.mod_action(target uuid, act text, room uuid default null, reason text default null, until_at timestamptz default null)
returns void language plpgsql security definer set search_path = public as $$
declare t_admin boolean; t_pos int;
begin
  if auth.uid() is null then raise exception 'Giriş gerekli'; end if;
  if target = auth.uid() then raise exception 'Bunu kendine uygulayamazsın'; end if;
  if act not in ('kick','mute','unmute','ban','unban','move') then raise exception 'Geçersiz işlem'; end if;
  if act = 'move' and not exists (select 1 from public.rooms where id = room) then raise exception 'Hedef oda bulunamadı'; end if;
  if not public.has_perm(case act when 'unmute' then 'mute' when 'unban' then 'ban' else act end) then
    raise exception 'Bu işlem için yetkin yok';
  end if;
  if act = 'ban' and until_at is not null and until_at <= now() then
    raise exception 'Ban bitiş tarihi gelecekte olmalı';
  end if;
  select coalesce(p.is_admin, false), coalesce(r.position, 0) into t_admin, t_pos
  from public.profiles p left join public.roles r on r.id = p.role_id where p.id = target;
  if not found then raise exception 'Üye bulunamadı'; end if;
  if t_admin then raise exception 'Yöneticiye bu işlem uygulanamaz'; end if;
  -- Sustur / odadan at: eşit rütbedekilere de uygulanabilir (üyeler birbirine yapabilir);
  -- ban ve taşıma için hedefin rolü seninkinden düşük olmalı.
  if not public.is_admin() and (
       (act in ('kick','mute','unmute') and t_pos > public.my_position())
    or (act not in ('kick','mute','unmute') and t_pos >= public.my_position())) then
    raise exception 'Rolü seninkinden yüksek birine bunu yapamazsın';
  end if;
  if act in ('ban','unban') then
    update public.profiles
       set banned = (act = 'ban'),
           ban_reason = case when act = 'ban' then reason end,
           ban_until  = case when act = 'ban' then mod_action.until_at end
     where id = target;
  end if;
  insert into public.admin_actions (target_uid, action, room_id, reason, until_at)
  values (target, act, room, reason, case when act = 'ban' then mod_action.until_at end);
end $$;
grant execute on function public.mod_action(uuid, text, uuid, text, timestamptz) to authenticated;


-- Yetkiler: "move" (taşıma) ayrı bir yetki. Üye rolü sustur + odadan at yapabilir; ban ve taşıma yetkili rollerde kalır.
update public.roles set perms = (select array_agg(distinct x) from unnest(perms || '{kick,mute}'::text[]) x) where is_default;
update public.roles set perms = (select array_agg(distinct x) from unnest(perms || '{move}'::text[]) x) where name in ('Moderatör','Yönetici');
