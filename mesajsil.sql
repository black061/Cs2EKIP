-- Herkes kendi mesajını silebilsin (yetkililer zaten admin.sql ile siliyor). Supabase > SQL Editor'de BİR KEZ çalıştır.
drop policy if exists "messages: kendi mesajını siler" on public.messages;
create policy "messages: kendi mesajını siler" on public.messages for delete to authenticated
  using (user_id = auth.uid());
