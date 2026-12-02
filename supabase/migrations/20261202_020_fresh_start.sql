-- ChemSAGE 020: fresh start for the library
--
-- The papers and notes uploaded during testing were cleared (rows and files), along with
-- notifications, the audit log and courses. Accounts, profiles, phone numbers, the roll
-- list, avatars and banners were kept. The old exam-archive and study-vault buckets were
-- emptied and deleted through the Storage API, so the policies stop naming them.

begin;

drop policy if exists "members read files" on storage.objects;
create policy "members read files" on storage.objects for select to authenticated
  using (bucket_id in ('past_papers', 'resources', 'avatars', 'banners'));

drop policy if exists "library delete" on storage.objects;
create policy "library delete" on storage.objects for delete to authenticated
  using (bucket_id in ('past_papers', 'resources') and (owner = auth.uid() or public.is_admin()));

commit;
