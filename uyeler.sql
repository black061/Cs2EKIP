-- ============================================================
-- Yankı · Sesli odaya üye daveti (Üyeler ekranındaki "Sesliye ekle")
-- Supabase > SQL Editor'de BİR KEZ çalıştır (mesajlar.sql'den SONRA). Tekrar çalıştırmak güvenli.
-- Özel arama penceresi ve ekran paylaşımı için SQL gerekmez.
-- ============================================================
alter table public.dms drop constraint if exists dms_kind_check;
alter table public.dms add constraint dms_kind_check check (kind in ('text', 'call', 'invite'));
