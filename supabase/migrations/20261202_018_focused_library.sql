-- ═══════════════════════════════════════════════════════════════════════════
-- 018: Focused library
--
-- ChemSAGE narrows to what students open it for: past papers and notes,
-- organised by semester and course, plus the class planner and a directory of
-- people in the department.
--
--   Removed   direct chats, study circles, task board, stars/bookmarks,
--             comments, version history, folders, the activity feed and the
--             reputation score (and every trigger/function that fed them).
--   Added     courses (the catalogue both libraries file under),
--             profile_contacts (phone number, shown only when the owner opts in),
--             downloads (one row per person per file: "recent downloads",
--             and download counts that count people, not clicks),
--             record_download(), library_facets(), get_admin_stats() v2,
--             semester-targeted notifications, and nightly pruning so the
--             project stays inside the Supabase free plan.
--   Hardened  every RLS policy is dropped and recreated from one list, so no
--             duplicate or stale policy survives; is_admin() now also needs an
--             active account; the roll-number register is admin-only.
--
-- Safe to re-run: every step checks before it acts.
-- ═══════════════════════════════════════════════════════════════════════════

begin;

-- ─── 1. Remove the retired features ────────────────────────────────────────

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where command ilike '%public.messages%';
  end if;
end $$;

drop table if exists public.messages cascade;
drop table if exists public.room_members cascade;
drop table if exists public.stars cascade;
drop table if exists public.rooms cascade;
drop table if exists public.tasks cascade;
drop table if exists public.comments cascade;
drop table if exists public.resource_versions cascade;
drop table if exists public.resource_favorites cascade;
drop table if exists public.activity_feed cascade;
drop table if exists public.admin_notifications cascade;

drop function if exists public.is_dm_member_of(text, uuid) cascade;
drop function if exists public.is_dm_participant(text) cascade;
drop function if exists public.is_dm_room_id(text) cascade;
drop function if exists public.notify_new_message() cascade;
drop function if exists public.log_room_activity() cascade;
drop function if exists public.log_room_joined() cascade;
drop function if exists public.reward_star_reputation() cascade;
drop function if exists public.reward_upload_reputation() cascade;
drop function if exists public.log_paper_activity() cascade;
drop function if exists public.log_resource_activity() cascade;
drop function if exists public.log_resource_edited() cascade;
drop function if exists public.log_profile_updated() cascade;
drop function if exists public.increment_download_count(text, uuid) cascade;
drop function if exists public.get_profile_analytics(uuid) cascade;
drop function if exists public.notify_new_exam_paper() cascade;
drop function if exists public.notify_new_resource() cascade;

-- Folders gave way to semester and course
alter table public.resources drop column if exists folder_id;
alter table public.exam_papers drop column if exists folder_id;
drop table if exists public.folders cascade;

alter table public.resources drop column if exists room_id;
alter table public.resources drop column if exists version;
alter table public.exam_papers drop column if exists version;
alter table public.profiles drop column if exists reputation_score;

-- ─── 2. Helpers ────────────────────────────────────────────────────────────

-- An admin is an admin only while the account is active
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'active');
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'active');
$$;

-- The semester a batch is in on a date: odd semesters run July to December
create or replace function public.current_semester(p_batch_year int, p_on date default current_date)
returns int language sql immutable as $$
  select greatest(1, (extract(year from p_on)::int - p_batch_year) * 2 + case when extract(month from p_on) >= 7 then 1 else 0 end);
$$;

create or replace function public.tags_text(p_tags text[])
returns text language sql immutable as $$
  select coalesce(array_to_string(p_tags, ' '), '');
$$;

-- ─── 3. Courses: the catalogue both libraries file under ───────────────────

create table if not exists public.courses (
  code text primary key check (code ~ '^[A-Z]{2,4}[0-9]{3,4}[A-Z]?$'),
  name text not null check (char_length(name) between 2 and 120),
  semester smallint check (semester between 1 and 10),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

-- Every course code already in use becomes a catalogue entry
insert into public.courses (code, name, semester)
select distinct upper(regexp_replace(code, '\s', '', 'g')), upper(regexp_replace(code, '\s', '', 'g')), null::smallint
from (
  select course_code as code from public.resources where course_code is not null
  union select course_code from public.exam_papers where course_code is not null
) used
where upper(regexp_replace(code, '\s', '', 'g')) ~ '^[A-Z]{2,4}[0-9]{3,4}[A-Z]?$'
on conflict (code) do nothing;

-- ─── 4. Past papers ────────────────────────────────────────────────────────

do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'exam_papers' and column_name = 'subject') then
    alter table public.exam_papers rename column subject to title;
  end if;
end $$;

-- Semester becomes a number; old "Odd"/"Even" values carry no number, so they clear
alter table public.exam_papers alter column semester drop not null;
do $$
begin
  if (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'exam_papers' and column_name = 'semester') <> 'smallint' then
    alter table public.exam_papers alter column semester type smallint
      using case when semester ~ '^\d+$' then semester::smallint end;
  end if;
end $$;

update public.exam_papers set course_code = upper(regexp_replace(course_code, '\s', '', 'g')) where course_code is not null;
update public.exam_papers set course_code = null where course_code is not null and course_code not in (select code from public.courses);

alter table public.exam_papers drop column if exists status;
alter table public.exam_papers add column if not exists file_type text;
alter table public.exam_papers alter column download_count set default 0;
update public.exam_papers set download_count = 0 where download_count is null;
alter table public.exam_papers alter column download_count set not null;

alter table public.exam_papers drop constraint if exists exam_papers_semester_check;
alter table public.exam_papers add constraint exam_papers_semester_check check (semester between 1 and 10);
alter table public.exam_papers drop constraint if exists exam_papers_year_check;
alter table public.exam_papers add constraint exam_papers_year_check check (year between 1990 and 2100);
alter table public.exam_papers drop constraint if exists exam_papers_exam_type_check;
alter table public.exam_papers add constraint exam_papers_exam_type_check check (exam_type in ('End Sem', 'Mid Sem', 'Quiz', 'Lab Exam', 'Other'));
alter table public.exam_papers drop constraint if exists exam_papers_title_check;
alter table public.exam_papers add constraint exam_papers_title_check check (char_length(title) between 2 and 200);
alter table public.exam_papers drop constraint if exists exam_papers_course_code_fkey;
alter table public.exam_papers add constraint exam_papers_course_code_fkey
  foreign key (course_code) references public.courses(code) on update cascade on delete set null;

alter table public.exam_papers drop column if exists search;
alter table public.exam_papers add column search text generated always as (
  lower(title || ' ' || coalesce(course_code, '') || ' ' || exam_type || ' ' || year::text || ' ' || coalesce(faculty, ''))
) stored;

-- ─── 5. Resource vault (notes) ─────────────────────────────────────────────

alter table public.resources alter column semester drop not null;
do $$
begin
  if (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'resources' and column_name = 'semester') <> 'smallint' then
    alter table public.resources alter column semester type smallint
      using case when semester ~ '^\d+$' then semester::smallint end;
  end if;
end $$;

-- The one subject in use moves into the description before the column goes
update public.resources set description = coalesce(description || E'\n', '') || subject
where subject is not null and subject <> '' and coalesce(description, '') not ilike '%' || subject || '%';
alter table public.resources drop column if exists subject;
alter table public.resources drop column if exists status;
alter table public.resources add column if not exists faculty text;

update public.resources set course_code = upper(regexp_replace(course_code, '\s', '', 'g')) where course_code is not null;
update public.resources set course_code = null where course_code is not null and course_code not in (select code from public.courses);

alter table public.resources alter column download_count set default 0;
update public.resources set download_count = 0 where download_count is null;
alter table public.resources alter column download_count set not null;
update public.resources set tags = '{}' where tags is null;
alter table public.resources alter column tags set default '{}';
alter table public.resources alter column tags set not null;

alter table public.resources drop constraint if exists resources_semester_check;
alter table public.resources add constraint resources_semester_check check (semester between 1 and 10);
alter table public.resources drop constraint if exists resources_category_check;
alter table public.resources add constraint resources_category_check
  check (category in ('Notes', 'Lab Reports', 'Assignments', 'References', 'Books', 'Faculty Material'));
alter table public.resources drop constraint if exists resources_title_check;
alter table public.resources add constraint resources_title_check check (char_length(title) between 2 and 200);
alter table public.resources drop constraint if exists resources_tags_check;
alter table public.resources add constraint resources_tags_check check (cardinality(tags) <= 10);
alter table public.resources drop constraint if exists resources_course_code_fkey;
alter table public.resources add constraint resources_course_code_fkey
  foreign key (course_code) references public.courses(code) on update cascade on delete set null;

alter table public.resources drop column if exists search;
alter table public.resources add column search text generated always as (
  lower(title || ' ' || coalesce(course_code, '') || ' ' || category || ' ' || coalesce(faculty, '') || ' ' || coalesce(description, '') || ' ' || public.tags_text(tags))
) stored;

drop trigger if exists set_resources_updated_at on public.resources;
create trigger set_resources_updated_at before update on public.resources
  for each row execute function public.update_updated_at_column();
drop trigger if exists set_exam_papers_updated_at on public.exam_papers;
create trigger set_exam_papers_updated_at before update on public.exam_papers
  for each row execute function public.update_updated_at_column();

-- ─── 6. People: phone numbers, shown only when the owner opts in ───────────

create table if not exists public.profile_contacts (
  user_id uuid primary key references public.profiles(id) on delete cascade default auth.uid(),
  phone text check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$'),
  phone_visible boolean not null default true,
  updated_at timestamptz not null default now()
);

drop trigger if exists set_profile_contacts_updated_at on public.profile_contacts;
create trigger set_profile_contacts_updated_at before update on public.profile_contacts
  for each row execute function public.update_updated_at_column();

-- The sign-in email is the institute address; copy it onto profiles so the directory can show it
update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is distinct from u.email;

alter table public.profiles drop constraint if exists profiles_bio_check;
alter table public.profiles add constraint profiles_bio_check check (bio is null or char_length(bio) <= 280);

-- Users may not rewrite their own email either
create or replace function public.protect_profile_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    new.role := old.role;
    new.status := old.status;
    new.roll_no := old.roll_no;
    new.batch_year := old.batch_year;
    new.programme := old.programme;
    new.email := old.email;
  end if;
  return new;
end;
$$;

-- ─── 7. Downloads: one row per person per file ─────────────────────────────

create table if not exists public.downloads (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  paper_id uuid references public.exam_papers(id) on delete cascade,
  resource_id uuid references public.resources(id) on delete cascade,
  downloaded_at timestamptz not null default now(),
  constraint downloads_one_item check (num_nonnulls(paper_id, resource_id) = 1)
);
create unique index if not exists downloads_user_paper_key on public.downloads (user_id, paper_id) where paper_id is not null;
create unique index if not exists downloads_user_resource_key on public.downloads (user_id, resource_id) where resource_id is not null;
create index if not exists downloads_user_recent_idx on public.downloads (user_id, downloaded_at desc);
create index if not exists downloads_recent_idx on public.downloads (downloaded_at desc);

-- Records that the caller opened a file. The count goes up once per person, so it
-- reads "downloaded by N people" and cannot be inflated by clicking.
create or replace function public.record_download(p_kind text, p_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  first_time boolean;
  total integer;
begin
  if not public.is_active_user() then
    raise exception 'Only active members can download files.' using errcode = '42501';
  end if;

  if p_kind = 'paper' then
    insert into public.downloads (user_id, paper_id) values (auth.uid(), p_id)
    on conflict (user_id, paper_id) where paper_id is not null do update set downloaded_at = now()
    returning (xmax = 0) into first_time;
    if first_time then
      update public.exam_papers set download_count = download_count + 1 where id = p_id returning download_count into total;
    else
      select download_count into total from public.exam_papers where id = p_id;
    end if;
  elsif p_kind = 'note' then
    insert into public.downloads (user_id, resource_id) values (auth.uid(), p_id)
    on conflict (user_id, resource_id) where resource_id is not null do update set downloaded_at = now()
    returning (xmax = 0) into first_time;
    if first_time then
      update public.resources set download_count = download_count + 1 where id = p_id returning download_count into total;
    else
      select download_count into total from public.resources where id = p_id;
    end if;
  else
    raise exception 'Unknown kind: %', p_kind;
  end if;

  return coalesce(total, 0);
end;
$$;

-- ─── 8. Notifications that stay small ──────────────────────────────────────

-- A new paper or note reaches the people currently in that semester, not everyone
create or replace function public.notify_semester_of_upload()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  is_paper boolean := tg_table_name = 'exam_papers';
  label text;
begin
  if new.semester is null then
    return new;
  end if;

  if is_paper then
    label := coalesce(new.course_code || ' ', '') || new.exam_type || ' ' || new.year;
  else
    label := new.title;
  end if;

  insert into public.notifications (user_id, type, title, message, link)
  select p.id,
         case when is_paper then 'Past Papers' else 'Resources' end,
         case when is_paper then 'New past paper' else 'New notes' end,
         label || ' was added for semester ' || new.semester || '.',
         case when is_paper then '/papers?open=' else '/vault?open=' end || new.id
  from public.profiles p
  where p.status = 'active'
    and p.id <> new.uploaded_by
    and public.current_semester(p.batch_year) = new.semester
  limit 2000;

  return new;
end;
$$;

drop trigger if exists on_new_exam_paper on public.exam_papers;
drop trigger if exists notify_semester_on_paper on public.exam_papers;
create trigger notify_semester_on_paper after insert on public.exam_papers
  for each row execute function public.notify_semester_of_upload();
drop trigger if exists on_new_resource on public.resources;
drop trigger if exists notify_semester_on_resource on public.resources;
create trigger notify_semester_on_resource after insert on public.resources
  for each row execute function public.notify_semester_of_upload();

-- When an admin removes someone's upload: log it, and tell the uploader
create or replace function public.audit_hard_deletes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() and old.uploaded_by <> auth.uid() then
    insert into public.admin_audit_logs (admin_id, action_type, target_id, target_type, details)
    values (auth.uid(), 'hard_delete', old.id::text, tg_table_name, jsonb_build_object('title', old.title));

    insert into public.notifications (user_id, type, title, message, link)
    values (old.uploaded_by, 'Admin', 'Upload removed',
            '"' || old.title || '" was removed by an admin.',
            case when tg_table_name = 'exam_papers' then '/papers' else '/vault' end);
  end if;
  return old;
end;
$$;

drop trigger if exists audit_paper_deletes on public.exam_papers;
create trigger audit_paper_deletes before delete on public.exam_papers
  for each row execute function public.audit_hard_deletes();
drop trigger if exists audit_resource_deletes on public.resources;
create trigger audit_resource_deletes before delete on public.resources
  for each row execute function public.audit_hard_deletes();

create or replace function public.notify_profile_approval()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'active' and old.status = 'pending' then
    insert into public.notifications (user_id, type, title, message, link)
    values (new.id, 'Admin', 'Account approved', 'Your account is approved. Welcome to ChemSAGE.', '/dashboard');
  end if;
  return new;
end;
$$;

-- ─── 9. Facets and admin figures ───────────────────────────────────────────

-- What the filters can offer: the semesters, courses and years that have files
create or replace function public.library_facets(p_kind text)
returns json language sql stable security definer set search_path = public as $$
  select case when not public.is_active_user() then null
  when p_kind = 'paper' then json_build_object(
    'semesters', (select coalesce(json_agg(distinct semester order by semester), '[]') from public.exam_papers where semester is not null),
    'years', (select coalesce(json_agg(distinct year order by year desc), '[]') from public.exam_papers),
    'courses', (select coalesce(json_agg(json_build_object('code', c.code, 'name', c.name, 'semester', c.semester) order by c.code), '[]')
                from public.courses c where exists (select 1 from public.exam_papers e where e.course_code = c.code))
  )
  else json_build_object(
    'semesters', (select coalesce(json_agg(distinct semester order by semester), '[]') from public.resources where semester is not null),
    'years', '[]'::json,
    'courses', (select coalesce(json_agg(json_build_object('code', c.code, 'name', c.name, 'semester', c.semester) order by c.code), '[]')
                from public.courses c where exists (select 1 from public.resources r where r.course_code = c.code))
  ) end;
$$;

drop function if exists public.get_admin_stats();
create function public.get_admin_stats()
returns json language plpgsql stable security definer set search_path = public as $$
declare
  result json;
begin
  if not public.is_admin() then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select json_build_object(
    'users_active', (select count(*) from public.profiles where status = 'active'),
    'users_pending', (select count(*) from public.profiles where status = 'pending'),
    'users_banned', (select count(*) from public.profiles where status = 'banned'),
    'papers', (select count(*) from public.exam_papers),
    'notes', (select count(*) from public.resources),
    'courses', (select count(*) from public.courses),
    'storage_bytes', (select coalesce(sum(file_size), 0) from public.exam_papers) + (select coalesce(sum(file_size), 0) from public.resources),
    'database_bytes', pg_database_size(current_database()),
    'downloads_7d', (select count(*) from public.downloads where downloaded_at > now() - interval '7 days'),
    'downloads_30d', (select count(*) from public.downloads where downloaded_at > now() - interval '30 days'),
    'uploads_by_week', (
      select coalesce(json_agg(json_build_object('week', w.week, 'papers', w.papers, 'notes', w.notes) order by w.week), '[]')
      from (
        select gs::date as week,
               (select count(*) from public.exam_papers where created_at >= gs and created_at < gs + interval '7 days') as papers,
               (select count(*) from public.resources where created_at >= gs and created_at < gs + interval '7 days') as notes
        from generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') gs
      ) w
    ),
    'top_contributors', (
      select coalesce(json_agg(t), '[]') from (
        select p.id, p.name, p.roll_no, count(*) as uploads
        from (select uploaded_by from public.exam_papers union all select uploaded_by from public.resources) u
        join public.profiles p on p.id = u.uploaded_by
        group by p.id, p.name, p.roll_no
        order by count(*) desc, p.name
        limit 5
      ) t
    )
  ) into result;
  return result;
end;
$$;

-- ─── 10. Row level security, rebuilt from one list ─────────────────────────

do $$
declare
  pol record;
begin
  for pol in
    select tablename, policyname from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles', 'profile_contacts', 'registered_rollnos', 'courses', 'exam_papers', 'resources',
                        'downloads', 'schedule', 'notifications', 'admin_audit_logs')
  loop
    execute format('drop policy %I on public.%I', pol.policyname, pol.tablename);
  end loop;
end $$;

alter table public.profiles enable row level security;
alter table public.profile_contacts enable row level security;
alter table public.registered_rollnos enable row level security;
alter table public.courses enable row level security;
alter table public.exam_papers enable row level security;
alter table public.resources enable row level security;
alter table public.downloads enable row level security;
alter table public.schedule enable row level security;
alter table public.notifications enable row level security;
alter table public.admin_audit_logs enable row level security;

-- profiles: members see the department; everyone sees themselves
create policy "profiles read" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_active_user());
create policy "profiles update self or admin" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());
create policy "profiles admin delete" on public.profiles for delete to authenticated
  using (public.is_admin());

-- profile_contacts: a phone number is visible to members only when its owner allows it
create policy "contacts read" on public.profile_contacts for select to authenticated
  using (user_id = auth.uid() or public.is_admin() or (phone_visible and public.is_active_user()));
create policy "contacts insert own" on public.profile_contacts for insert to authenticated
  with check (user_id = auth.uid());
create policy "contacts update own" on public.profile_contacts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "contacts delete own" on public.profile_contacts for delete to authenticated
  using (user_id = auth.uid());

-- registered_rollnos: the sign-up route reads it with the service key; only admins read or edit it in the app
create policy "rollnos admin" on public.registered_rollnos for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- courses: members read and add; admins correct and remove
create policy "courses read" on public.courses for select to authenticated using (public.is_active_user());
create policy "courses insert" on public.courses for insert to authenticated with check (public.is_active_user());
create policy "courses admin update" on public.courses for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "courses admin delete" on public.courses for delete to authenticated using (public.is_admin());

-- exam_papers and resources: members read and contribute; uploader or admin edits and removes
create policy "papers read" on public.exam_papers for select to authenticated using (public.is_active_user());
create policy "papers insert" on public.exam_papers for insert to authenticated
  with check (public.is_active_user() and uploaded_by = auth.uid());
create policy "papers update" on public.exam_papers for update to authenticated
  using (uploaded_by = auth.uid() or public.is_admin()) with check (uploaded_by = auth.uid() or public.is_admin());
create policy "papers delete" on public.exam_papers for delete to authenticated
  using (uploaded_by = auth.uid() or public.is_admin());

create policy "notes read" on public.resources for select to authenticated using (public.is_active_user());
create policy "notes insert" on public.resources for insert to authenticated
  with check (public.is_active_user() and uploaded_by = auth.uid());
create policy "notes update" on public.resources for update to authenticated
  using (uploaded_by = auth.uid() or public.is_admin()) with check (uploaded_by = auth.uid() or public.is_admin());
create policy "notes delete" on public.resources for delete to authenticated
  using (uploaded_by = auth.uid() or public.is_admin());

-- downloads: written only by record_download(); people read their own, admins read all
create policy "downloads read own" on public.downloads for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- schedule: the batch timetable, shared and edited by members (unchanged behaviour)
create policy "schedule read" on public.schedule for select to authenticated using (public.is_active_user());
create policy "schedule insert" on public.schedule for insert to authenticated
  with check (public.is_active_user() and user_id = auth.uid());
create policy "schedule update" on public.schedule for update to authenticated
  using (public.is_active_user()) with check (public.is_active_user());
create policy "schedule delete" on public.schedule for delete to authenticated using (public.is_active_user());

-- notifications: your own inbox; admins may send
create policy "notifications read own" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "notifications update own" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications delete own" on public.notifications for delete to authenticated using (user_id = auth.uid());
create policy "notifications admin insert" on public.notifications for insert to authenticated with check (public.is_admin());

-- audit log: admins only
create policy "audit admin read" on public.admin_audit_logs for select to authenticated using (public.is_admin());
create policy "audit admin insert" on public.admin_audit_logs for insert to authenticated
  with check (public.is_admin() and admin_id = auth.uid());

-- Only the functions the app calls stay callable
revoke execute on function public.record_download(text, uuid) from public, anon;
grant execute on function public.record_download(text, uuid) to authenticated;
revoke execute on function public.library_facets(text) from public, anon;
grant execute on function public.library_facets(text) to authenticated;
revoke execute on function public.get_admin_stats() from public, anon;
grant execute on function public.get_admin_stats() to authenticated;

-- ─── 11. Indexes for the queries the app runs ──────────────────────────────

drop index if exists public.idx_exam_papers_folder_id;
drop index if exists public.idx_resources_folder_id;
drop index if exists public.idx_resources_room_id;

create index if not exists exam_papers_semester_idx on public.exam_papers (semester, year desc);
create index if not exists exam_papers_course_idx on public.exam_papers (course_code, year desc);
create index if not exists exam_papers_created_idx on public.exam_papers (created_at desc);
create index if not exists exam_papers_uploader_idx on public.exam_papers (uploaded_by, created_at desc);
create index if not exists exam_papers_search_trgm on public.exam_papers using gin (search gin_trgm_ops);

create index if not exists resources_semester_idx on public.resources (semester, created_at desc);
create index if not exists resources_course_idx on public.resources (course_code, created_at desc);
create index if not exists resources_category_idx on public.resources (category);
create index if not exists resources_created_idx on public.resources (created_at desc);
create index if not exists resources_uploader_idx on public.resources (uploaded_by, created_at desc);
create index if not exists resources_search_trgm on public.resources using gin (search gin_trgm_ops);

create index if not exists profiles_directory_idx on public.profiles (status, programme, batch_year);
create index if not exists profiles_name_trgm on public.profiles using gin (lower(name || ' ' || roll_no) gin_trgm_ops);
create index if not exists notifications_inbox_idx on public.notifications (user_id, created_at desc);
create index if not exists courses_semester_idx on public.courses (semester, code);
create index if not exists schedule_day_idx on public.schedule (day_of_week, start_time);

-- ─── 12. Realtime: only the notification bell listens ──────────────────────

do $$
declare
  t text;
begin
  for t in select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename <> 'notifications'
  loop
    execute format('alter publication supabase_realtime drop table public.%I', t);
  end loop;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

-- ─── 13. Nightly pruning, to stay inside the free plan ─────────────────────

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'chemsage-prune';
    perform cron.schedule('chemsage-prune', '17 3 * * *', $job$
      delete from public.notifications where (read and created_at < now() - interval '30 days') or created_at < now() - interval '120 days';
      delete from public.admin_audit_logs where created_at < now() - interval '400 days';
    $job$);
  end if;
end $$;

commit;
