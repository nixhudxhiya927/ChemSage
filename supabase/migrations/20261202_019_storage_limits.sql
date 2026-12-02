-- ═══════════════════════════════════════════════════════════════════════════
-- 019: Storage, sized for the free plan
--
-- New uploads go to two buckets: past_papers and resources. The older
-- exam-archive and study-vault buckets stay readable because existing rows
-- still point at them, but nobody can add to them. Avatars and banners keep
-- their own small buckets. The chat-attachments bucket goes with the chats.
--
-- Limits: 25 MB per paper or note (the free plan allows 50 MB per file and
-- 1 GB in total), 2 MB per avatar, 4 MB per banner, and only document and
-- image types.
--
-- Every storage policy is dropped and recreated from this one list.
-- ═══════════════════════════════════════════════════════════════════════════

begin;

update storage.buckets set public = true, file_size_limit = 26214400,
  allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
where id = 'past_papers';

update storage.buckets set public = true, file_size_limit = 26214400,
  allowed_mime_types = array[
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain'
  ]
where id = 'resources';

update storage.buckets set public = true, file_size_limit = 2097152,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'avatars';

update storage.buckets set public = true, file_size_limit = 4194304,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'banners';

do $$
declare
  pol record;
begin
  for pol in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'
  loop
    execute format('drop policy %I on storage.objects', pol.policyname);
  end loop;
end $$;

-- Removing a file through the API needs read access to it as well; every bucket is public anyway
create policy "members read files" on storage.objects for select to authenticated
  using (bucket_id in ('past_papers', 'resources', 'exam-archive', 'study-vault', 'avatars', 'banners'));

-- Library files: public URLs (so downloads need no signed link), members upload,
-- the uploader or an admin replaces or removes
create policy "library upload" on storage.objects for insert to authenticated
  with check (bucket_id in ('past_papers', 'resources') and public.is_active_user() and owner = auth.uid());
create policy "library update" on storage.objects for update to authenticated
  using (bucket_id in ('past_papers', 'resources') and (owner = auth.uid() or public.is_admin()));
create policy "library delete" on storage.objects for delete to authenticated
  using (bucket_id in ('past_papers', 'resources', 'exam-archive', 'study-vault') and (owner = auth.uid() or public.is_admin()));

-- Avatars and banners: the file name starts with the owner's id
create policy "profile images upload" on storage.objects for insert to authenticated
  with check (bucket_id in ('avatars', 'banners') and (storage.filename(name) like auth.uid()::text || '%'));
create policy "profile images update" on storage.objects for update to authenticated
  using (bucket_id in ('avatars', 'banners') and (owner = auth.uid() or public.is_admin()));
create policy "profile images delete" on storage.objects for delete to authenticated
  using (bucket_id in ('avatars', 'banners') and (owner = auth.uid() or public.is_admin()));

commit;
