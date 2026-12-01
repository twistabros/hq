-- Setup photos: public-read bucket, uploads allowed from the shift page (anon), path = <event>/<staff>/<n>.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('setup-photos', 'setup-photos', true, 10485760, array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do update set public = true, file_size_limit = 10485760, allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic'];

drop policy if exists "setup photos read" on storage.objects;
create policy "setup photos read" on storage.objects for select to anon, authenticated using (bucket_id = 'setup-photos');
drop policy if exists "setup photos upload" on storage.objects;
create policy "setup photos upload" on storage.objects for insert to anon, authenticated with check (bucket_id = 'setup-photos');
drop policy if exists "setup photos replace" on storage.objects;
create policy "setup photos replace" on storage.objects for update to anon, authenticated using (bucket_id = 'setup-photos');
