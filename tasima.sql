-- Üyeleri odalar arasında taşıma (sürükle-bırak). Supabase > SQL Editor'de BİR KEZ çalıştır.
do $$ declare c record; begin
  for c in select conname from pg_constraint
           where conrelid = 'public.admin_actions'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%action%' loop
    execute format('alter table public.admin_actions drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.admin_actions add constraint admin_actions_action_check
  check (action in ('kick','mute','unmute','ban','unban','move'));

create or replace function public.mod_action(target uuid, act text, room uuid default null, reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare t_admin boolean; t_pos int;
begin
  if auth.uid() is null then raise exception 'Giriş gerekli'; end if;
  if target = auth.uid() then raise exception 'Bunu kendine uygulayamazsın'; end if;
  if act not in ('kick','mute','unmute','ban','unban','move') then raise exception 'Geçersiz işlem'; end if;
  if act = 'move' and room is null then raise exception 'Hedef oda gerekli'; end if;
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
