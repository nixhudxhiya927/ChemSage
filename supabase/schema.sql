-- ChemSAGE: the complete database, in one file.
--
-- This is everything the app needs from a Supabase project: 16 tables, 39 functions,
-- 21 triggers, 71 indexes, 42 row-level security policies, the storage buckets and
-- their rules, live notifications and the nightly clean-up job. It holds no data and no secrets.
--
-- To set up a new project: open the Supabase SQL editor, paste this file and run it once.
-- It runs as one transaction, so if anything fails nothing is left half-made. Then make the
-- first admin (the last lines of this file say how).
--
-- It is written for a new, empty project. Do not run it on a database that already has
-- these tables; changes to an existing database are made as separate, one-off scripts.

begin;

-- Functions are created before the tables they read; their bodies are checked when they run
set local check_function_bodies = off;
set local client_min_messages = warning;
-- Every name below is written in full, so nothing depends on the search path
set local search_path = '';


-- ═══ Extensions ══════════════════════════════════════════════════════════════════════════

create extension if not exists pg_trgm with schema extensions;   -- fast "contains" search on titles and names
create extension if not exists pg_cron;   -- the nightly clean-up job


-- ═══ Functions ═══════════════════════════════════════════════════════════════════════════


CREATE FUNCTION public.admin_update_user_role(target_user_id uuid, new_role text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Verify caller is admin
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: You must be an administrator to perform this action.';
  END IF;

  -- Ensure valid role
  IF new_role NOT IN ('student', 'admin') THEN
    RAISE EXCEPTION 'Invalid role: %', new_role;
  END IF;

  -- Prevent modifying own role
  IF target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot modify your own role.';
  END IF;

  -- Perform update (temporarily bypassing any triggers if necessary, but triggers should be fine if is_admin() works)
  -- Since we are running as SECURITY DEFINER, is_admin() will still work, but we are explicitly doing the update.
  UPDATE public.profiles
  SET role = new_role, updated_at = now()
  WHERE id = target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found.';
  END IF;

  RETURN TRUE;
END;
$$;


CREATE FUNCTION public.admin_update_user_status(target_user_id uuid, new_status text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Verify caller is admin
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: You must be an administrator to perform this action.';
  END IF;

  -- Ensure valid status
  IF new_status NOT IN ('active', 'banned', 'pending') THEN
    RAISE EXCEPTION 'Invalid status: %', new_status;
  END IF;

  -- Prevent modifying own status
  IF target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot modify your own status.';
  END IF;

  -- Perform update
  UPDATE public.profiles
  SET status = new_status, updated_at = now()
  WHERE id = target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found.';
  END IF;

  RETURN TRUE;
END;
$$;


CREATE FUNCTION public.audit_hard_deletes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


CREATE FUNCTION public.audit_profile_changes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  IF public.is_admin() THEN
    IF NEW.status != OLD.status AND (NEW.status = 'banned' OR OLD.status = 'banned') THEN
      INSERT INTO public.admin_audit_logs (admin_id, action_type, target_id, target_type, details)
      VALUES (auth.uid(), CASE WHEN NEW.status = 'banned' THEN 'ban_user' ELSE 'unban_user' END, NEW.id::text, 'user', jsonb_build_object('name', NEW.name));
    END IF;
    
    IF NEW.role != OLD.role THEN
      INSERT INTO public.admin_audit_logs (admin_id, action_type, target_id, target_type, details)
      VALUES (auth.uid(), CASE WHEN NEW.role = 'admin' THEN 'grant_admin' ELSE 'revoke_admin' END, NEW.id::text, 'user', jsonb_build_object('name', NEW.name));
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


CREATE FUNCTION public.check_file_url(p_url text, p_kind text, p_owner uuid, p_preview boolean) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  m text[];
begin
  if p_url is null then
    if p_preview then return null; end if;
    raise exception 'A file is required.';
  end if;
  m := regexp_match(p_url, '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/([a-z_]+)/([0-9a-f-]{36})/(previews/)?[A-Za-z0-9._-]+$');
  if m is null or m[2] <> p_owner::text or (m[3] is not null) <> p_preview then
    raise exception 'That file link is not allowed. Upload the file through ChemSAGE.' using errcode = '42501';
  end if;
  if m[1] = (case when p_kind = 'paper' then 'past_papers' else 'resources' end) then return m[1]; end if;
  if m[1] = 'large_files' then return m[1]; end if;
  raise exception 'That file is in the wrong place. Upload it again.' using errcode = '42501';
end;
$_$;


CREATE FUNCTION public.consume_file_quota(p_kind text, p_id uuid, p_action text) RETURNS json
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  uid uuid := auth.uid();
  l public.app_limits;
  item record;
  admin boolean := public.is_admin();
  window_limit int;
  retry timestamptz;
  reason text;
  v_message text;
  used bigint;
  total int;
  v_repeat boolean := false;
begin
  if not public.is_active_user() then
    raise exception 'Only active members can open files.' using errcode = '42501';
  end if;
  if p_action not in ('view', 'download', 'thumb') then
    raise exception 'Unknown action: %', p_action;
  end if;
  if p_kind = 'paper' then
    select id, title, file_url, preview_url, file_size, file_type, download_count into item from public.exam_papers where id = p_id;
  elsif p_kind = 'note' then
    select id, title, file_url, preview_url, file_size, file_type, download_count into item from public.resources where id = p_id;
  else
    raise exception 'Unknown kind: %', p_kind;
  end if;
  if not found then
    return json_build_object('ok', false, 'reason', 'not_found', 'message', 'That file is no longer in the library.');
  end if;

  if p_action = 'thumb' then
    return json_build_object('ok', true, 'file_url', item.file_url, 'preview_url', item.preview_url, 'file_type', item.file_type, 'title', item.title);
  end if;

  perform pg_advisory_xact_lock(hashtext('chemsage-quota:' || uid::text));
  select * into l from public.app_limits where id;

  if p_action = 'view' then
    v_repeat := exists (select 1 from public.file_events where user_id = uid and action = 'view' and item_id = p_id and at > now() - interval '30 minutes');
    if not v_repeat and not admin then
      window_limit := l.views_per_10min;
      select at + interval '10 minutes' into retry from public.file_events
      where user_id = uid and action = 'view' and at > now() - interval '10 minutes'
      order by at desc offset window_limit - 1 limit 1;
      if retry is not null then
        reason := 'views_burst';
        v_message := 'You have opened ' || window_limit || ' previews in 10 minutes. You can open more at ' || public.ist_time(retry) || '.';
      else
        window_limit := l.views_per_day;
        select at + interval '1 day' into retry from public.file_events
        where user_id = uid and action = 'view' and at > now() - interval '1 day'
        order by at desc offset window_limit - 1 limit 1;
        if retry is not null then
          reason := 'views_day';
          v_message := 'You have opened ' || window_limit || ' previews today. You can open more at ' || public.ist_time(retry) || '.';
        end if;
      end if;
    end if;
    if reason is null and not v_repeat then
      insert into public.file_events (user_id, kind, item_id, action, bytes) values (uid, p_kind, p_id, 'view', 0);
    end if;
  else
    v_repeat := exists (select 1 from public.file_events where user_id = uid and action = 'download' and item_id = p_id and at > now() - interval '2 minutes');
    if not v_repeat and not admin then
      window_limit := l.downloads_per_10min;
      select at + interval '10 minutes' into retry from public.file_events
      where user_id = uid and action = 'download' and at > now() - interval '10 minutes'
      order by at desc offset window_limit - 1 limit 1;
      if retry is not null then
        reason := 'downloads_burst';
        v_message := 'You have downloaded ' || window_limit || ' files in 10 minutes. You can download more at ' || public.ist_time(retry) || '.';
      else
        window_limit := l.downloads_per_day;
        select at + interval '1 day' into retry from public.file_events
        where user_id = uid and action = 'download' and at > now() - interval '1 day'
        order by at desc offset window_limit - 1 limit 1;
        if retry is not null then
          reason := 'downloads_day';
          v_message := 'You have downloaded ' || window_limit || ' files today. You can download more at ' || public.ist_time(retry) || '.';
        else
          select coalesce(sum(bytes), 0), min(at) + interval '1 day' into used, retry
          from public.file_events where user_id = uid and action = 'download' and at > now() - interval '1 day';
          if used + coalesce(item.file_size, 0) > l.download_mb_per_day::bigint * 1048576 then
            reason := 'download_bytes';
            v_message := 'This file would take you past today''s ' || l.download_mb_per_day || ' MB of downloads. You can download it at '
                       || public.ist_time(retry) || ', or preview it now.';
          else
            retry := null;
          end if;
        end if;
      end if;
    end if;
    if reason is null then
      if not v_repeat then
        insert into public.file_events (user_id, kind, item_id, action, bytes) values (uid, p_kind, p_id, 'download', coalesce(item.file_size, 0));
      end if;
      total := public.record_download(p_kind, p_id);
    end if;
  end if;

  if reason is not null then
    -- One notice per few hours, so a person who keeps trying is not flooded
    if not exists (select 1 from public.notifications where user_id = uid and type = 'System' and title = 'Limit reached' and created_at > now() - interval '3 hours') then
      insert into public.notifications (user_id, type, title, message, link)
      values (uid, 'System', 'Limit reached', v_message || ' Limits keep ChemSAGE free for everyone.', null);
    end if;
    return json_build_object('ok', false, 'reason', reason, 'retry_at', retry, 'message', v_message, 'quota', public.my_quota());
  end if;

  return json_build_object('ok', true, 'file_url', item.file_url, 'preview_url', item.preview_url, 'file_size', item.file_size,
                           'file_type', item.file_type, 'title', item.title, 'count', coalesce(total, item.download_count),
                           'quota', public.my_quota());
end;
$$;


CREATE FUNCTION public.consume_large_grant(p_size bigint) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  grant_id uuid;
begin
  update public.upload_requests set status = 'used', used_at = now()
  where id = (select id from public.upload_requests
              where user_id = auth.uid() and status = 'approved' and expires_at > now()
                and coalesce(approved_mb, 0)::bigint * 1048576 >= coalesce(p_size, 0)
              order by approved_mb, decided_at limit 1)
  returning id into grant_id;
  return grant_id;
end;
$$;


CREATE FUNCTION public.current_semester(p_batch_year integer, p_on date DEFAULT CURRENT_DATE) RETURNS integer
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select greatest(1, (extract(year from p_on)::int - p_batch_year) * 2 + case when extract(month from p_on) >= 7 then 1 else 0 end);
$$;


CREATE FUNCTION public.folder_name(p_id uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select name from public.library_folders where id = p_id;
$$;


CREATE FUNCTION public.get_admin_stats() RETURNS json
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


CREATE FUNCTION public.get_orphan_users() RETURNS TABLE(id uuid, email text, created_at timestamp with time zone, raw_user_meta_data jsonb)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  RETURN QUERY
  SELECT au.id, au.email::text, au.created_at, au.raw_user_meta_data
  FROM auth.users au
  LEFT JOIN public.profiles p ON au.id = p.id
  WHERE p.id IS NULL;
END;
$$;


CREATE FUNCTION public.guard_library_folder() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    if not public.is_admin() and (select count(*) from public.library_folders where created_by = auth.uid() and created_at > now() - interval '1 day') >= 30 then
      raise exception 'You can make 30 folders a day. Try again tomorrow.';
    end if;
  else
    new.kind := old.kind;
    new.course_code := old.course_code;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;


CREATE FUNCTION public.guard_library_row() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare
  v_kind text := case when tg_table_name = 'exam_papers' then 'paper' else 'note' end;
  l public.app_limits;
  member boolean := current_user in ('authenticated', 'anon');
  admin boolean := public.is_admin();
  used_count int;
  used_bytes bigint;
  bucket text;
  grant_id uuid;
begin
  select * into l from public.app_limits where id;

  if tg_op = 'INSERT' then
    if member then
      new.file_size := coalesce(public.stored_file_size(new.file_url), new.file_size);
      if not admin then
        select count(*), coalesce(sum(file_size), 0) into used_count, used_bytes
        from (select file_size from public.exam_papers where uploaded_by = auth.uid() and created_at > now() - interval '1 day'
              union all
              select file_size from public.resources where uploaded_by = auth.uid() and created_at > now() - interval '1 day') recent;
        if used_count >= l.uploads_per_day then
          raise exception 'You have reached today''s upload limit of % files. It frees up over the next 24 hours.', l.uploads_per_day;
        end if;
        if used_bytes + coalesce(new.file_size, 0) > l.upload_mb_per_day::bigint * 1048576 then
          raise exception 'This would pass today''s upload limit of % MB. Compress the file or try again tomorrow.', l.upload_mb_per_day;
        end if;
      end if;
      new.download_count := 0;
      new.created_at := now();
      bucket := public.check_file_url(new.file_url, v_kind, new.uploaded_by, false);
      perform public.check_file_url(new.preview_url, v_kind, new.uploaded_by, true);
      if bucket = 'large_files' then
        grant_id := public.consume_large_grant(new.file_size);
        if grant_id is null then
          raise exception 'A larger upload needs an admin''s approval for a file this size first.' using errcode = '42501';
        end if;
      end if;
    end if;
    new.moved_by := null;
    new.moved_at := null;
  else
    if member then
      if not admin then
        new.uploaded_by := old.uploaded_by;
        new.download_count := old.download_count;
      end if;
      new.created_at := old.created_at;
      new.moved_by := old.moved_by;
      new.moved_at := old.moved_at;
      if new.file_url is distinct from old.file_url then
        bucket := public.check_file_url(new.file_url, v_kind, auth.uid(), false);
        new.file_size := coalesce(public.stored_file_size(new.file_url), new.file_size);
        if bucket = 'large_files' then
          grant_id := public.consume_large_grant(new.file_size);
          if grant_id is null then
            raise exception 'A larger upload needs an admin''s approval for a file this size first.' using errcode = '42501';
          end if;
        end if;
      elsif not admin then
        new.file_size := old.file_size;
      end if;
      if new.preview_url is distinct from old.preview_url and new.preview_url is not null then
        perform public.check_file_url(new.preview_url, v_kind, auth.uid(), true);
      end if;
    end if;
    -- A file that changes place records who moved it
    if (new.course_code, new.folder_id, new.semester) is distinct from (old.course_code, old.folder_id, old.semester) then
      new.moved_by := auth.uid();
      new.moved_at := now();
    end if;
  end if;

  -- A folder belongs to one course in one library
  if new.folder_id is not null and not exists (
    select 1 from public.library_folders f where f.id = new.folder_id and f.kind = v_kind and f.course_code = new.course_code
  ) then
    if tg_op = 'UPDATE' and new.course_code is distinct from old.course_code and new.folder_id = old.folder_id then
      new.folder_id := null;
    else
      raise exception 'That folder belongs to a different course.';
    end if;
  end if;
  return new;
end;
$$;


CREATE FUNCTION public.guard_upload_request() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare
  l public.app_limits;
begin
  select * into l from public.app_limits where id;
  if tg_op = 'INSERT' then
    if not public.is_active_user() then
      raise exception 'Only active members can ask for a larger upload.' using errcode = '42501';
    end if;
    new.user_id := auth.uid();
    new.status := 'pending';
    new.decided_by := null;
    new.decided_at := null;
    new.decision_note := null;
    new.approved_mb := null;
    new.expires_at := null;
    new.used_at := null;
    new.created_at := now();
    if new.file_size > l.large_file_mb::bigint * 1048576 then
      raise exception 'Files over % MB cannot be stored, even with approval. Compress it or split it into parts.', l.large_file_mb;
    end if;
    if (select count(*) from public.upload_requests where user_id = auth.uid() and status in ('pending', 'approved')) >= 3 then
      raise exception 'You already have 3 open requests. Wait for an admin to answer them.';
    end if;
    if (select count(*) from public.upload_requests where user_id = auth.uid() and created_at > now() - interval '1 day') >= 5 then
      raise exception 'You can ask for 5 larger uploads a day. Try again tomorrow.';
    end if;
    return new;
  end if;

  -- Updates: an admin decides; the person who asked may only withdraw a pending request
  if public.is_admin() then
    if new.status is distinct from old.status then
      if old.status <> 'pending' and new.status in ('approved', 'rejected') then
        raise exception 'This request was already answered.';
      end if;
      if new.status in ('approved', 'rejected') then
        new.decided_by := auth.uid();
        new.decided_at := now();
        new.expires_at := case when new.status = 'approved' then now() + interval '7 days' end;
      end if;
      -- The admin chooses how big this one file may be: at least the file, at most the large-file limit
      if new.status = 'approved' then
        new.approved_mb := least(l.large_file_mb, greatest(
          ceil(old.file_size / 1048576.0)::int,
          coalesce(new.approved_mb, ceil(old.file_size * 1.1 / 1048576.0)::int + 1)));
      else
        new.approved_mb := old.approved_mb;
      end if;
    else
      new.approved_mb := old.approved_mb;
    end if;
  elsif current_user in ('authenticated', 'anon') then
    if old.user_id <> auth.uid() or old.status <> 'pending' or new.status <> 'cancelled' then
      raise exception 'You can only withdraw your own pending request.' using errcode = '42501';
    end if;
    new := old;
    new.status := 'cancelled';
  end if;
  new.user_id := old.user_id;
  new.file_size := old.file_size;
  new.file_name := old.file_name;
  new.created_at := old.created_at;
  return new;
end;
$$;


CREATE FUNCTION public.has_large_upload_grant() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.is_active_user() and exists (
    select 1 from public.upload_requests
    where user_id = auth.uid() and status = 'approved' and expires_at > now()
  );
$$;


CREATE FUNCTION public.hit_rate_limit(p_key text, p_max integer, p_window_seconds integer) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  n int;
begin
  perform pg_advisory_xact_lock(hashtext('chemsage-rate:' || p_key));
  select count(*) into n from public.rate_hits where key = p_key and at > now() - make_interval(secs => p_window_seconds);
  if n >= p_max then return false; end if;
  insert into public.rate_hits (key) values (p_key);
  return true;
end;
$$;


CREATE FUNCTION public.is_active_user() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'active')
     and public.session_alive();
$$;


CREATE FUNCTION public.is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'active')
     and public.session_alive();
$$;


CREATE FUNCTION public.ist_time(p_at timestamp with time zone) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select case when (p_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date
              then to_char(p_at at time zone 'Asia/Kolkata', 'HH24:MI')
              else to_char(p_at at time zone 'Asia/Kolkata', 'HH24:MI "on" FMDD Mon') end;
$$;


CREATE FUNCTION public.library_facets(p_kind text) RETURNS json
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


CREATE FUNCTION public.library_tree(p_kind text) RETURNS json
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with items as (
    select course_code, folder_id from public.exam_papers where p_kind = 'paper'
    union all
    select course_code, folder_id from public.resources where p_kind = 'note'
  ),
  used as (
    select course_code from items where course_code is not null
    union select course_code from public.library_folders where kind = p_kind
  )
  select case when not public.is_active_user() then null else json_build_object(
    'unfiled', (select count(*) from items where course_code is null),
    'courses', coalesce((
      select json_agg(json_build_object(
        'code', c.code, 'name', c.name, 'semester', c.semester,
        'files', (select count(*) from items i where i.course_code = c.code),
        'loose', (select count(*) from items i where i.course_code = c.code and i.folder_id is null),
        'folders', coalesce((
          select json_agg(json_build_object('id', f.id, 'name', f.name, 'created_by', f.created_by,
                                            'files', (select count(*) from items i where i.folder_id = f.id)) order by lower(f.name))
          from public.library_folders f where f.kind = p_kind and f.course_code = c.code), '[]'::json)
      ) order by c.semester nulls last, c.code)
      from public.courses c where c.code in (select course_code from used)), '[]'::json)
  ) end;
$$;


CREATE FUNCTION public.log_library_activity() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_kind text := case when tg_table_name = 'exam_papers' then 'paper' else 'note' end;
  ignored text[] := array['download_count', 'updated_at', 'search', 'course_code', 'folder_id', 'semester', 'moved_by', 'moved_at', 'preview_url', 'file_url', 'file_size', 'file_type'];
begin
  if tg_op = 'DELETE' then
    delete from public.library_activity where item_id = old.id;
    return old;
  end if;
  if tg_op = 'INSERT' then
    insert into public.library_activity (kind, item_id, actor_id, action, details)
    values (v_kind, new.id, coalesce(auth.uid(), new.uploaded_by), 'uploaded',
            jsonb_build_object('course', new.course_code, 'folder', public.folder_name(new.folder_id), 'semester', new.semester));
    return new;
  end if;
  if (new.course_code, new.folder_id, new.semester) is distinct from (old.course_code, old.folder_id, old.semester) then
    insert into public.library_activity (kind, item_id, actor_id, action, details)
    values (v_kind, new.id, auth.uid(), 'moved', jsonb_build_object(
      'from', jsonb_build_object('course', old.course_code, 'folder', public.folder_name(old.folder_id), 'semester', old.semester),
      'to', jsonb_build_object('course', new.course_code, 'folder', public.folder_name(new.folder_id), 'semester', new.semester)));
  end if;
  if new.file_url is distinct from old.file_url then
    insert into public.library_activity (kind, item_id, actor_id, action, details)
    values (v_kind, new.id, auth.uid(), 'replaced_file', jsonb_build_object('size', new.file_size));
  elsif (to_jsonb(new) - ignored) is distinct from (to_jsonb(old) - ignored) then
    insert into public.library_activity (kind, item_id, actor_id, action, details)
    values (v_kind, new.id, auth.uid(), 'edited', '{}'::jsonb);
  end if;
  return new;
end;
$$;


CREATE FUNCTION public.move_library_item(p_kind text, p_id uuid, p_course text, p_folder uuid DEFAULT NULL::uuid, p_semester integer DEFAULT NULL::integer) RETURNS json
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  course_sem smallint;
  moved json;
begin
  if not public.is_active_user() then
    raise exception 'Only active members can organise files.' using errcode = '42501';
  end if;
  if p_kind not in ('paper', 'note') then
    raise exception 'Unknown kind: %', p_kind;
  end if;
  if not public.is_admin() and (select count(*) from public.library_activity where actor_id = auth.uid() and action = 'moved' and at > now() - interval '1 hour') >= 120 then
    raise exception 'You have moved 120 files in the last hour. Take a break and try again later.';
  end if;
  if p_course is not null then
    select semester into course_sem from public.courses where code = p_course;
    if not found then
      raise exception 'That course is not in the catalogue.';
    end if;
  end if;
  if p_folder is not null and not exists (select 1 from public.library_folders where id = p_folder and kind = p_kind and course_code = p_course) then
    raise exception 'That folder belongs to a different course.';
  end if;
  if p_semester is not null and (p_semester < 1 or p_semester > 10) then
    raise exception 'Semester must be between 1 and 10.';
  end if;

  if p_kind = 'paper' then
    update public.exam_papers set course_code = p_course, folder_id = p_folder, semester = coalesce(p_semester, course_sem, semester)
    where id = p_id returning json_build_object('id', id, 'course_code', course_code, 'folder_id', folder_id, 'semester', semester, 'moved_by', moved_by, 'moved_at', moved_at) into moved;
  else
    update public.resources set course_code = p_course, folder_id = p_folder, semester = coalesce(p_semester, course_sem, semester)
    where id = p_id returning json_build_object('id', id, 'course_code', course_code, 'folder_id', folder_id, 'semester', semester, 'moved_by', moved_by, 'moved_at', moved_at) into moved;
  end if;
  if moved is null then
    raise exception 'That file is no longer in the library.';
  end if;
  return moved;
end;
$$;


CREATE FUNCTION public.my_quota() RETURNS json
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  uid uuid := auth.uid();
  l public.app_limits;
  d_count int; d_bytes bigint; d_burst int; d_reset timestamptz;
  v_count int; v_burst int; v_reset timestamptz;
  u_count int; u_bytes bigint; u_reset timestamptz;
begin
  if uid is null then return null; end if;
  select * into l from public.app_limits where id;

  select count(*), coalesce(sum(bytes), 0), min(at) + interval '1 day' into d_count, d_bytes, d_reset
  from public.file_events where user_id = uid and action = 'download' and at > now() - interval '1 day';
  select count(*) into d_burst from public.file_events where user_id = uid and action = 'download' and at > now() - interval '10 minutes';
  select count(*), min(at) + interval '1 day' into v_count, v_reset
  from public.file_events where user_id = uid and action = 'view' and at > now() - interval '1 day';
  select count(*) into v_burst from public.file_events where user_id = uid and action = 'view' and at > now() - interval '10 minutes';
  select count(*), coalesce(sum(file_size), 0), min(created_at) + interval '1 day' into u_count, u_bytes, u_reset
  from (select created_at, file_size from public.exam_papers where uploaded_by = uid and created_at > now() - interval '1 day'
        union all
        select created_at, file_size from public.resources where uploaded_by = uid and created_at > now() - interval '1 day') recent;

  return json_build_object(
    'exempt', public.is_admin(),
    'downloads', json_build_object('used', d_count, 'limit', l.downloads_per_day, 'bytes', d_bytes,
                                   'bytes_limit', l.download_mb_per_day::bigint * 1048576,
                                   'burst', d_burst, 'burst_limit', l.downloads_per_10min, 'resets_at', d_reset),
    'views', json_build_object('used', v_count, 'limit', l.views_per_day, 'burst', v_burst,
                               'burst_limit', l.views_per_10min, 'resets_at', v_reset),
    'uploads', json_build_object('used', u_count, 'limit', l.uploads_per_day, 'bytes', u_bytes,
                                 'bytes_limit', l.upload_mb_per_day::bigint * 1048576, 'resets_at', u_reset),
    'max_file_bytes', l.max_file_mb::bigint * 1048576,
    'large_file_bytes', l.large_file_mb::bigint * 1048576,
    'large_grant', (select json_build_object('id', r.id, 'file_name', r.file_name, 'file_size', r.file_size,
                                             'approved_bytes', r.approved_mb::bigint * 1048576, 'expires_at', r.expires_at)
                    from public.upload_requests r
                    where r.user_id = uid and r.status = 'approved' and r.expires_at > now()
                    order by r.decided_at limit 1),
    'pending_requests', (select count(*) from public.upload_requests where user_id = uid and status = 'pending')
  );
end;
$$;


CREATE FUNCTION public.my_sessions() RETURNS TABLE(id uuid, created_at timestamp with time zone, last_active timestamp with time zone, user_agent text, ip text, current boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'auth'
    AS $$
  select s.id, s.created_at,
         greatest(s.updated_at, coalesce(s.refreshed_at at time zone 'UTC', s.created_at)) as last_active,
         s.user_agent, host(s.ip), s.id::text = coalesce(auth.jwt() ->> 'session_id', '')
  from auth.sessions s
  where s.user_id = auth.uid() and (s.not_after is null or s.not_after > now())
  order by 6 desc, 3 desc;
$$;


CREATE FUNCTION public.notify_profile_approval() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.status = 'active' and old.status = 'pending' then
    insert into public.notifications (user_id, type, title, message, link)
    values (new.id, 'Admin', 'Account approved', 'Your account is approved. Welcome to ChemSAGE.', '/dashboard');
  end if;
  return new;
end;
$$;


CREATE FUNCTION public.notify_semester_of_upload() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


CREATE FUNCTION public.notify_upload_request() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  who text;
  size_mb text;
begin
  size_mb := round(new.file_size / 1048576.0, 1)::text || ' MB';
  if tg_op = 'INSERT' then
    select name into who from public.profiles where id = new.user_id;
    insert into public.notifications (user_id, type, title, message, link)
    select p.id, 'Admin', 'Larger upload requested',
           coalesce(who, 'A member') || ' asks to upload "' || new.file_name || '" (' || size_mb || '): ' || left(new.reason, 140),
           '/admin?tab=approvals'
    from public.profiles p where p.role = 'admin' and p.status = 'active';
  elsif new.status is distinct from old.status and new.status in ('approved', 'rejected') then
    insert into public.notifications (user_id, type, title, message, link)
    values (new.user_id, 'Admin',
            case when new.status = 'approved' then 'Larger upload approved' else 'Larger upload declined' end,
            case when new.status = 'approved'
                 then 'You can upload "' || new.file_name || '" once in the next 7 days, up to ' || new.approved_mb || ' MB.'
                 else 'Your request to upload "' || new.file_name || '" was declined.' end
              || coalesce(' Note: ' || new.decision_note, ''),
            case when new.kind = 'paper' then '/papers' else '/vault' end);
  end if;
  return new;
end;
$$;


CREATE FUNCTION public.prevent_role_status_self_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  -- If the user is not an admin and is modifying their own profile
  IF NOT public.is_admin() AND NEW.id = auth.uid() THEN
    -- Prevent changing role
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'You cannot modify your own role';
    END IF;
    -- Prevent changing status
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'You cannot modify your own status';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


CREATE FUNCTION public.protect_profile_columns() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


CREATE FUNCTION public.record_download(p_kind text, p_id uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


CREATE FUNCTION public.repair_user(target_user_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_email text;
  v_meta jsonb;
  v_name text;
  v_roll_no text;
  v_programme text;
  v_batch_year int;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  -- Get auth.users details
  SELECT email, raw_user_meta_data INTO v_email, v_meta
  FROM auth.users
  WHERE id = target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found in auth.users';
  END IF;

  v_name := v_meta->>'name';
  v_roll_no := v_meta->>'rollNo';
  v_programme := v_meta->>'programme';
  v_batch_year := (v_meta->>'batch_year')::int;

  IF v_name IS NULL OR v_roll_no IS NULL OR v_programme IS NULL OR v_batch_year IS NULL THEN
    RAISE EXCEPTION 'Missing metadata in auth.users';
  END IF;

  -- Insert profile
  INSERT INTO public.profiles (id, roll_no, name, programme, batch_year, status, role, email)
  VALUES (target_user_id, v_roll_no, v_name, v_programme, v_batch_year, 'pending', 'student', v_email)
  ON CONFLICT (id) DO NOTHING;

  -- Log action
  INSERT INTO public.admin_audit_logs (admin_id, action_type, target_id, target_type, details)
  VALUES (auth.uid(), 'User Repair (Admin Manual Repair)', target_user_id::text, 'Profile', jsonb_build_object('roll_no', v_roll_no, 'email', v_email));

  RETURN TRUE;
END;
$$;


CREATE FUNCTION public.revoke_my_session(p_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'auth'
    AS $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if p_id::text = coalesce(auth.jwt() ->> 'session_id', '') then
    raise exception 'Use Sign out to end the session on this device.';
  end if;
  delete from auth.sessions where id = p_id and user_id = auth.uid();
  return found;
end;
$$;


CREATE FUNCTION public.session_alive() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'auth'
    AS $$
  select coalesce(auth.jwt() ->> 'session_id', '') = ''
      or exists (select 1 from auth.sessions s where s.id = (auth.jwt() ->> 'session_id')::uuid);
$$;


CREATE FUNCTION public.storage_upload_allowed() RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  l public.app_limits;
  n int;
  b bigint;
begin
  if not public.is_active_user() then return false; end if;
  if public.is_admin() then return true; end if;
  select * into l from public.app_limits where id;
  select count(*), coalesce(sum((metadata ->> 'size')::bigint), 0) into n, b
  from storage.objects
  where owner = auth.uid() and bucket_id in ('past_papers', 'resources', 'large_files')
    and created_at > now() - interval '1 day' and name not like '%/previews/%';
  return n < l.uploads_per_day * 3 and b < l.upload_mb_per_day::bigint * 1048576 * 2;
end;
$$;


CREATE FUNCTION public.stored_file_size(p_url text) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
  select (o.metadata ->> 'size')::bigint
  from storage.objects o,
       regexp_match(p_url, '/storage/v1/object/(?:public|authenticated|sign)/([a-z_]+)/(.+)$') m
  where o.bucket_id = m[1] and o.name = m[2]
    and (storage.foldername(o.name))[1] = auth.uid()::text
  limit 1;
$_$;


CREATE FUNCTION public.sync_bucket_limits() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if new.large_file_mb < new.max_file_mb then
    new.large_file_mb := new.max_file_mb;
  end if;
  update storage.buckets set file_size_limit = new.max_file_mb::bigint * 1048576 where id in ('past_papers', 'resources');
  update storage.buckets set file_size_limit = new.large_file_mb::bigint * 1048576 where id = 'large_files';
  return new;
end;
$$;


CREATE FUNCTION public.tags_text(p_tags text[]) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select coalesce(array_to_string(p_tags, ' '), '');
$$;


CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
   NEW.updated_at = now();
   RETURN NEW;
END;
$$;


-- ═══ Tables ══════════════════════════════════════════════════════════════════════════════


CREATE TABLE public.admin_audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    admin_id uuid,
    action_type text NOT NULL,
    target_id text,
    target_type text NOT NULL,
    details jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


CREATE TABLE public.app_limits (
    id boolean DEFAULT true NOT NULL,
    downloads_per_day integer DEFAULT 60 NOT NULL,
    download_mb_per_day integer DEFAULT 750 NOT NULL,
    downloads_per_10min integer DEFAULT 20 NOT NULL,
    views_per_day integer DEFAULT 250 NOT NULL,
    views_per_10min integer DEFAULT 50 NOT NULL,
    uploads_per_day integer DEFAULT 25 NOT NULL,
    upload_mb_per_day integer DEFAULT 400 NOT NULL,
    max_file_mb integer DEFAULT 50 NOT NULL,
    large_file_mb integer DEFAULT 50 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT app_limits_download_mb_per_day_check CHECK (((download_mb_per_day >= 10) AND (download_mb_per_day <= 100000))),
    CONSTRAINT app_limits_downloads_per_10min_check CHECK (((downloads_per_10min >= 1) AND (downloads_per_10min <= 1000))),
    CONSTRAINT app_limits_downloads_per_day_check CHECK (((downloads_per_day >= 1) AND (downloads_per_day <= 10000))),
    CONSTRAINT app_limits_id_check CHECK (id),
    CONSTRAINT app_limits_large_file_mb_check CHECK (((large_file_mb >= 1) AND (large_file_mb <= 500))),
    CONSTRAINT app_limits_max_file_mb_check CHECK (((max_file_mb >= 1) AND (max_file_mb <= 500))),
    CONSTRAINT app_limits_upload_mb_per_day_check CHECK (((upload_mb_per_day >= 10) AND (upload_mb_per_day <= 10000))),
    CONSTRAINT app_limits_uploads_per_day_check CHECK (((uploads_per_day >= 1) AND (uploads_per_day <= 1000))),
    CONSTRAINT app_limits_views_per_10min_check CHECK (((views_per_10min >= 1) AND (views_per_10min <= 1000))),
    CONSTRAINT app_limits_views_per_day_check CHECK (((views_per_day >= 1) AND (views_per_day <= 10000)))
);


CREATE TABLE public.courses (
    code text NOT NULL,
    name text NOT NULL,
    semester smallint,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT courses_code_check CHECK ((code ~ '^[A-Z]{2,4}[0-9]{3,4}[A-Z]?$'::text)),
    CONSTRAINT courses_name_check CHECK (((char_length(name) >= 2) AND (char_length(name) <= 120))),
    CONSTRAINT courses_semester_check CHECK (((semester >= 1) AND (semester <= 10)))
);


CREATE TABLE public.downloads (
    id bigint NOT NULL,
    user_id uuid NOT NULL,
    paper_id uuid,
    resource_id uuid,
    downloaded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT downloads_one_item CHECK ((num_nonnulls(paper_id, resource_id) = 1))
);


ALTER TABLE public.downloads ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.downloads_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


CREATE TABLE public.exam_papers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    exam_type text NOT NULL,
    year integer NOT NULL,
    semester smallint,
    file_url text NOT NULL,
    uploaded_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    file_size bigint,
    download_count integer DEFAULT 0 NOT NULL,
    course_code text,
    faculty text,
    updated_at timestamp with time zone DEFAULT now(),
    file_type text,
    search text GENERATED ALWAYS AS (lower(((((((((title || ' '::text) || COALESCE(course_code, ''::text)) || ' '::text) || exam_type) || ' '::text) || (year)::text) || ' '::text) || COALESCE(faculty, ''::text)))) STORED,
    folder_id uuid,
    preview_url text,
    moved_by uuid,
    moved_at timestamp with time zone,
    CONSTRAINT exam_papers_exam_type_check CHECK ((exam_type = ANY (ARRAY['End Sem'::text, 'Mid Sem'::text, 'Quiz'::text, 'Lab Exam'::text, 'Other'::text]))),
    CONSTRAINT exam_papers_semester_check CHECK (((semester >= 1) AND (semester <= 10))),
    CONSTRAINT exam_papers_title_check CHECK (((char_length(title) >= 2) AND (char_length(title) <= 200))),
    CONSTRAINT exam_papers_year_check CHECK (((year >= 1990) AND (year <= 2100)))
);


CREATE TABLE public.file_events (
    id bigint NOT NULL,
    user_id uuid NOT NULL,
    kind text NOT NULL,
    item_id uuid NOT NULL,
    action text NOT NULL,
    bytes bigint DEFAULT 0 NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT file_events_action_check CHECK ((action = ANY (ARRAY['view'::text, 'download'::text]))),
    CONSTRAINT file_events_kind_check CHECK ((kind = ANY (ARRAY['paper'::text, 'note'::text])))
);


ALTER TABLE public.file_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.file_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


CREATE TABLE public.library_activity (
    id bigint NOT NULL,
    kind text NOT NULL,
    item_id uuid NOT NULL,
    actor_id uuid,
    action text NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT library_activity_action_check CHECK ((action = ANY (ARRAY['uploaded'::text, 'moved'::text, 'edited'::text, 'replaced_file'::text]))),
    CONSTRAINT library_activity_kind_check CHECK ((kind = ANY (ARRAY['paper'::text, 'note'::text])))
);


ALTER TABLE public.library_activity ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.library_activity_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


CREATE TABLE public.library_folders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kind text NOT NULL,
    course_code text NOT NULL,
    name text NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT library_folders_kind_check CHECK ((kind = ANY (ARRAY['paper'::text, 'note'::text]))),
    CONSTRAINT library_folders_name_check CHECK ((((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 60)) AND (name !~ '[<>/\\]'::text)))
);


CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    type text NOT NULL,
    message text NOT NULL,
    read boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    link text,
    title text,
    CONSTRAINT notifications_type_check CHECK ((type = ANY (ARRAY['auth'::text, 'synergy_group'::text, 'vault'::text, 'Resources'::text, 'Past Papers'::text, 'Study Circles'::text, 'Tasks'::text, 'Messages'::text, 'Admin'::text, 'System'::text])))
);


CREATE TABLE public.profile_contacts (
    user_id uuid DEFAULT auth.uid() NOT NULL,
    phone text,
    phone_visible boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT profile_contacts_phone_check CHECK (((phone IS NULL) OR (phone ~ '^\+?[0-9 ()-]{7,20}$'::text)))
);


CREATE TABLE public.profiles (
    id uuid NOT NULL,
    roll_no text NOT NULL,
    name text NOT NULL,
    programme text NOT NULL,
    batch_year integer NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    role text DEFAULT 'student'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    avatar_url text,
    banner_url text,
    bio text,
    academic_interests text[] DEFAULT '{}'::text[],
    preferred_subjects text[] DEFAULT '{}'::text[],
    last_active timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now(),
    email text,
    CONSTRAINT profiles_bio_check CHECK (((bio IS NULL) OR (char_length(bio) <= 280))),
    CONSTRAINT profiles_role_check CHECK ((role = ANY (ARRAY['student'::text, 'admin'::text]))),
    CONSTRAINT profiles_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'banned'::text])))
);


CREATE TABLE public.rate_hits (
    key text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL
);


CREATE TABLE public.registered_rollnos (
    roll_no text NOT NULL,
    name text NOT NULL,
    programme text NOT NULL,
    batch_year integer NOT NULL,
    imported_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT registered_rollnos_programme_check CHECK ((programme = ANY (ARRAY['BS'::text, 'MSc'::text, 'PhD'::text])))
);


CREATE TABLE public.resources (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    category text NOT NULL,
    file_url text NOT NULL,
    file_type text,
    uploaded_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    file_size bigint,
    download_count integer DEFAULT 0 NOT NULL,
    course_code text,
    semester smallint,
    description text,
    updated_at timestamp with time zone DEFAULT now(),
    faculty text,
    search text GENERATED ALWAYS AS (lower(((((((((((title || ' '::text) || COALESCE(course_code, ''::text)) || ' '::text) || category) || ' '::text) || COALESCE(faculty, ''::text)) || ' '::text) || COALESCE(description, ''::text)) || ' '::text) || public.tags_text(tags)))) STORED,
    folder_id uuid,
    preview_url text,
    moved_by uuid,
    moved_at timestamp with time zone,
    CONSTRAINT resources_category_check CHECK ((category = ANY (ARRAY['Notes'::text, 'Lab Reports'::text, 'Assignments'::text, 'References'::text, 'Books'::text, 'Faculty Material'::text]))),
    CONSTRAINT resources_semester_check CHECK (((semester >= 1) AND (semester <= 10))),
    CONSTRAINT resources_tags_check CHECK ((cardinality(tags) <= 10)),
    CONSTRAINT resources_title_check CHECK (((char_length(title) >= 2) AND (char_length(title) <= 200)))
);


CREATE TABLE public.schedule (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    subject text NOT NULL,
    type text NOT NULL,
    room_no text NOT NULL,
    day_of_week text NOT NULL,
    start_time time without time zone NOT NULL,
    end_time time without time zone NOT NULL,
    CONSTRAINT schedule_type_check CHECK ((type = ANY (ARRAY['Lecture'::text, 'Lab'::text, 'Tutorial'::text])))
);


CREATE TABLE public.upload_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid DEFAULT auth.uid() NOT NULL,
    kind text NOT NULL,
    file_name text NOT NULL,
    file_size bigint NOT NULL,
    reason text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    decided_by uuid,
    decided_at timestamp with time zone,
    decision_note text,
    approved_mb integer,
    expires_at timestamp with time zone,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT upload_requests_approved_mb_check CHECK (((approved_mb IS NULL) OR ((approved_mb >= 1) AND (approved_mb <= 500)))),
    CONSTRAINT upload_requests_decision_note_check CHECK (((decision_note IS NULL) OR (char_length(decision_note) <= 300))),
    CONSTRAINT upload_requests_file_name_check CHECK (((char_length(file_name) >= 1) AND (char_length(file_name) <= 200))),
    CONSTRAINT upload_requests_file_size_check CHECK ((file_size > 0)),
    CONSTRAINT upload_requests_kind_check CHECK ((kind = ANY (ARRAY['paper'::text, 'note'::text]))),
    CONSTRAINT upload_requests_reason_check CHECK (((char_length(btrim(reason)) >= 10) AND (char_length(btrim(reason)) <= 500))),
    CONSTRAINT upload_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'used'::text, 'cancelled'::text])))
);


-- ═══ Primary keys, unique and check constraints ══════════════════════════════════════════


ALTER TABLE ONLY public.admin_audit_logs
    ADD CONSTRAINT admin_audit_logs_pkey PRIMARY KEY (id);


ALTER TABLE ONLY public.app_limits
    ADD CONSTRAINT app_limits_pkey PRIMARY KEY (id);


ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_pkey PRIMARY KEY (code);


ALTER TABLE ONLY public.downloads
    ADD CONSTRAINT downloads_pkey PRIMARY KEY (id);


ALTER TABLE ONLY public.exam_papers
    ADD CONSTRAINT exam_papers_pkey PRIMARY KEY (id);


ALTER TABLE ONLY public.file_events
    ADD CONSTRAINT file_events_pkey PRIMARY KEY (id);


ALTER TABLE ONLY public.library_activity
    ADD CONSTRAINT library_activity_pkey PRIMARY KEY (id);


ALTER TABLE ONLY public.library_folders
    ADD CONSTRAINT library_folders_pkey PRIMARY KEY (id);


ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


ALTER TABLE ONLY public.profile_contacts
    ADD CONSTRAINT profile_contacts_pkey PRIMARY KEY (user_id);


ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_email_key UNIQUE (email);


ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_key UNIQUE (id);


ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_roll_no_key UNIQUE (roll_no);


ALTER TABLE ONLY public.registered_rollnos
    ADD CONSTRAINT registered_rollnos_pkey PRIMARY KEY (roll_no);


ALTER TABLE ONLY public.resources
    ADD CONSTRAINT resources_pkey PRIMARY KEY (id);


ALTER TABLE ONLY public.schedule
    ADD CONSTRAINT schedule_pkey PRIMARY KEY (id);


ALTER TABLE ONLY public.upload_requests
    ADD CONSTRAINT upload_requests_pkey PRIMARY KEY (id);


-- ═══ Indexes ═════════════════════════════════════════════════════════════════════════════


CREATE INDEX courses_semester_idx ON public.courses USING btree (semester, code);


CREATE INDEX downloads_recent_idx ON public.downloads USING btree (downloaded_at DESC);


CREATE UNIQUE INDEX downloads_user_paper_key ON public.downloads USING btree (user_id, paper_id) WHERE (paper_id IS NOT NULL);


CREATE INDEX downloads_user_recent_idx ON public.downloads USING btree (user_id, downloaded_at DESC);


CREATE UNIQUE INDEX downloads_user_resource_key ON public.downloads USING btree (user_id, resource_id) WHERE (resource_id IS NOT NULL);


CREATE INDEX exam_papers_course_idx ON public.exam_papers USING btree (course_code, year DESC);


CREATE INDEX exam_papers_created_idx ON public.exam_papers USING btree (created_at DESC);


CREATE INDEX exam_papers_folder_idx ON public.exam_papers USING btree (folder_id) WHERE (folder_id IS NOT NULL);


CREATE INDEX exam_papers_search_trgm ON public.exam_papers USING gin (search extensions.gin_trgm_ops);


CREATE INDEX exam_papers_semester_idx ON public.exam_papers USING btree (semester, year DESC);


CREATE INDEX exam_papers_uploader_idx ON public.exam_papers USING btree (uploaded_by, created_at DESC);


CREATE INDEX file_events_user_idx ON public.file_events USING btree (user_id, action, at DESC);


CREATE INDEX idx_audit_logs_admin ON public.admin_audit_logs USING btree (admin_id);


CREATE INDEX idx_audit_logs_created ON public.admin_audit_logs USING btree (created_at DESC);


CREATE INDEX idx_audit_logs_target ON public.admin_audit_logs USING btree (target_type, target_id);


CREATE INDEX idx_exam_papers_course_code ON public.exam_papers USING btree (course_code);


CREATE INDEX idx_exam_papers_created_at ON public.exam_papers USING btree (created_at DESC);


CREATE INDEX idx_exam_papers_subject ON public.exam_papers USING btree (title);


CREATE INDEX idx_exam_papers_uploaded_by ON public.exam_papers USING btree (uploaded_by);


CREATE INDEX idx_exam_papers_year_sem ON public.exam_papers USING btree (year, semester);


CREATE INDEX idx_notifications_created_at ON public.notifications USING btree (created_at DESC);


CREATE INDEX idx_notifications_user_read ON public.notifications USING btree (user_id, read);


CREATE INDEX idx_resources_category ON public.resources USING btree (category);


CREATE INDEX idx_resources_course_code ON public.resources USING btree (course_code);


CREATE INDEX idx_resources_created_at ON public.resources USING btree (created_at DESC);


CREATE INDEX idx_resources_download_count ON public.resources USING btree (download_count DESC);


CREATE INDEX idx_resources_semester ON public.resources USING btree (semester);


CREATE INDEX idx_resources_uploaded_by ON public.resources USING btree (uploaded_by);


CREATE INDEX idx_schedule_user_day ON public.schedule USING btree (user_id, day_of_week);


CREATE INDEX library_activity_actor_idx ON public.library_activity USING btree (actor_id, action, at DESC);


CREATE INDEX library_activity_item_idx ON public.library_activity USING btree (item_id, at DESC);


CREATE UNIQUE INDEX library_folders_name_key ON public.library_folders USING btree (kind, course_code, lower(btrim(name)));


CREATE INDEX notifications_inbox_idx ON public.notifications USING btree (user_id, created_at DESC);


CREATE INDEX profiles_directory_idx ON public.profiles USING btree (status, programme, batch_year);


CREATE INDEX profiles_name_trgm ON public.profiles USING gin (lower(((name || ' '::text) || roll_no)) extensions.gin_trgm_ops);


CREATE INDEX rate_hits_key_idx ON public.rate_hits USING btree (key, at DESC);


CREATE INDEX resources_category_idx ON public.resources USING btree (category);


CREATE INDEX resources_course_idx ON public.resources USING btree (course_code, created_at DESC);


CREATE INDEX resources_created_idx ON public.resources USING btree (created_at DESC);


CREATE INDEX resources_folder_idx ON public.resources USING btree (folder_id) WHERE (folder_id IS NOT NULL);


CREATE INDEX resources_search_trgm ON public.resources USING gin (search extensions.gin_trgm_ops);


CREATE INDEX resources_semester_idx ON public.resources USING btree (semester, created_at DESC);


CREATE INDEX resources_tags_idx ON public.resources USING gin (tags);


CREATE INDEX resources_title_fts_idx ON public.resources USING gin (to_tsvector('english'::regconfig, title));


CREATE INDEX resources_uploader_idx ON public.resources USING btree (uploaded_by, created_at DESC);


CREATE INDEX schedule_day_idx ON public.schedule USING btree (day_of_week, start_time);


CREATE INDEX trgm_idx_exam_papers_course_code ON public.exam_papers USING gin (course_code extensions.gin_trgm_ops);


CREATE INDEX trgm_idx_profiles_name ON public.profiles USING gin (name extensions.gin_trgm_ops);


CREATE INDEX trgm_idx_profiles_roll_no ON public.profiles USING gin (roll_no extensions.gin_trgm_ops);


CREATE INDEX trgm_idx_resources_course_code ON public.resources USING gin (course_code extensions.gin_trgm_ops);


CREATE INDEX trgm_idx_resources_title ON public.resources USING gin (title extensions.gin_trgm_ops);


CREATE INDEX upload_requests_pending_idx ON public.upload_requests USING btree (status, created_at) WHERE (status = 'pending'::text);


CREATE INDEX upload_requests_user_idx ON public.upload_requests USING btree (user_id, status, created_at DESC);


-- ═══ Triggers ════════════════════════════════════════════════════════════════════════════


CREATE TRIGGER audit_paper_deletes BEFORE DELETE ON public.exam_papers FOR EACH ROW EXECUTE FUNCTION public.audit_hard_deletes();


CREATE TRIGGER audit_profile_updates AFTER UPDATE OF status, role ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.audit_profile_changes();


CREATE TRIGGER audit_resource_deletes BEFORE DELETE ON public.resources FOR EACH ROW EXECUTE FUNCTION public.audit_hard_deletes();


CREATE TRIGGER guard_library_folder BEFORE INSERT OR UPDATE ON public.library_folders FOR EACH ROW EXECUTE FUNCTION public.guard_library_folder();


CREATE TRIGGER guard_paper_row BEFORE INSERT OR UPDATE ON public.exam_papers FOR EACH ROW EXECUTE FUNCTION public.guard_library_row();


CREATE TRIGGER guard_resource_row BEFORE INSERT OR UPDATE ON public.resources FOR EACH ROW EXECUTE FUNCTION public.guard_library_row();


CREATE TRIGGER guard_upload_request BEFORE INSERT OR UPDATE ON public.upload_requests FOR EACH ROW EXECUTE FUNCTION public.guard_upload_request();


CREATE TRIGGER log_paper_activity AFTER INSERT OR DELETE OR UPDATE ON public.exam_papers FOR EACH ROW EXECUTE FUNCTION public.log_library_activity();


CREATE TRIGGER log_resource_activity AFTER INSERT OR DELETE OR UPDATE ON public.resources FOR EACH ROW EXECUTE FUNCTION public.log_library_activity();


CREATE TRIGGER notify_semester_on_paper AFTER INSERT ON public.exam_papers FOR EACH ROW EXECUTE FUNCTION public.notify_semester_of_upload();


CREATE TRIGGER notify_semester_on_resource AFTER INSERT ON public.resources FOR EACH ROW EXECUTE FUNCTION public.notify_semester_of_upload();


CREATE TRIGGER notify_upload_request AFTER INSERT OR UPDATE ON public.upload_requests FOR EACH ROW EXECUTE FUNCTION public.notify_upload_request();


CREATE TRIGGER on_profile_approved AFTER UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.notify_profile_approval();


CREATE TRIGGER prevent_role_status_change BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.prevent_role_status_self_change();


CREATE TRIGGER protect_profile_columns_trigger BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.protect_profile_columns();


CREATE TRIGGER set_exam_papers_updated_at BEFORE UPDATE ON public.exam_papers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


CREATE TRIGGER set_library_folders_updated_at BEFORE UPDATE ON public.library_folders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


CREATE TRIGGER set_profile_contacts_updated_at BEFORE UPDATE ON public.profile_contacts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


CREATE TRIGGER set_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


CREATE TRIGGER set_resources_updated_at BEFORE UPDATE ON public.resources FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


CREATE TRIGGER sync_bucket_limits BEFORE UPDATE ON public.app_limits FOR EACH ROW EXECUTE FUNCTION public.sync_bucket_limits();


-- ═══ Foreign keys ════════════════════════════════════════════════════════════════════════


ALTER TABLE ONLY public.admin_audit_logs
    ADD CONSTRAINT admin_audit_logs_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


ALTER TABLE ONLY public.app_limits
    ADD CONSTRAINT app_limits_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


ALTER TABLE ONLY public.downloads
    ADD CONSTRAINT downloads_paper_id_fkey FOREIGN KEY (paper_id) REFERENCES public.exam_papers(id) ON DELETE CASCADE;


ALTER TABLE ONLY public.downloads
    ADD CONSTRAINT downloads_resource_id_fkey FOREIGN KEY (resource_id) REFERENCES public.resources(id) ON DELETE CASCADE;


ALTER TABLE ONLY public.downloads
    ADD CONSTRAINT downloads_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


ALTER TABLE ONLY public.exam_papers
    ADD CONSTRAINT exam_papers_course_code_fkey FOREIGN KEY (course_code) REFERENCES public.courses(code) ON UPDATE CASCADE ON DELETE SET NULL;


ALTER TABLE ONLY public.exam_papers
    ADD CONSTRAINT exam_papers_folder_id_fkey FOREIGN KEY (folder_id) REFERENCES public.library_folders(id) ON DELETE SET NULL;


ALTER TABLE ONLY public.exam_papers
    ADD CONSTRAINT exam_papers_moved_by_fkey FOREIGN KEY (moved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


ALTER TABLE ONLY public.exam_papers
    ADD CONSTRAINT exam_papers_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.profiles(id) ON DELETE CASCADE;


ALTER TABLE ONLY public.file_events
    ADD CONSTRAINT file_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


ALTER TABLE ONLY public.library_activity
    ADD CONSTRAINT library_activity_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


ALTER TABLE ONLY public.library_folders
    ADD CONSTRAINT library_folders_course_code_fkey FOREIGN KEY (course_code) REFERENCES public.courses(code) ON UPDATE CASCADE ON DELETE CASCADE;


ALTER TABLE ONLY public.library_folders
    ADD CONSTRAINT library_folders_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


ALTER TABLE ONLY public.profile_contacts
    ADD CONSTRAINT profile_contacts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


ALTER TABLE ONLY public.resources
    ADD CONSTRAINT resources_course_code_fkey FOREIGN KEY (course_code) REFERENCES public.courses(code) ON UPDATE CASCADE ON DELETE SET NULL;


ALTER TABLE ONLY public.resources
    ADD CONSTRAINT resources_folder_id_fkey FOREIGN KEY (folder_id) REFERENCES public.library_folders(id) ON DELETE SET NULL;


ALTER TABLE ONLY public.resources
    ADD CONSTRAINT resources_moved_by_fkey FOREIGN KEY (moved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


ALTER TABLE ONLY public.resources
    ADD CONSTRAINT resources_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.profiles(id) ON DELETE CASCADE;


ALTER TABLE ONLY public.schedule
    ADD CONSTRAINT schedule_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


ALTER TABLE ONLY public.upload_requests
    ADD CONSTRAINT upload_requests_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


ALTER TABLE ONLY public.upload_requests
    ADD CONSTRAINT upload_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


-- ═══ Row-level security: policies ════════════════════════════════════════════════════════


CREATE POLICY "activity read" ON public.library_activity FOR SELECT TO authenticated USING (public.is_active_user());


-- ═══ Row-level security: switched on for every table ═════════════════════════════════════


ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;


ALTER TABLE public.app_limits ENABLE ROW LEVEL SECURITY;


-- ═══ Row-level security: policies ════════════════════════════════════════════════════════


CREATE POLICY "audit admin insert" ON public.admin_audit_logs FOR INSERT TO authenticated WITH CHECK ((public.is_admin() AND (admin_id = auth.uid())));


CREATE POLICY "audit admin read" ON public.admin_audit_logs FOR SELECT TO authenticated USING (public.is_admin());


CREATE POLICY "contacts delete own" ON public.profile_contacts FOR DELETE TO authenticated USING ((user_id = auth.uid()));


CREATE POLICY "contacts insert own" ON public.profile_contacts FOR INSERT TO authenticated WITH CHECK ((user_id = auth.uid()));


CREATE POLICY "contacts read" ON public.profile_contacts FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.is_admin() OR (phone_visible AND public.is_active_user())));


CREATE POLICY "contacts update own" ON public.profile_contacts FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));


-- ═══ Row-level security: switched on for every table ═════════════════════════════════════


ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;


-- ═══ Row-level security: policies ════════════════════════════════════════════════════════


CREATE POLICY "courses admin delete" ON public.courses FOR DELETE TO authenticated USING (public.is_admin());


CREATE POLICY "courses admin update" ON public.courses FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


CREATE POLICY "courses insert" ON public.courses FOR INSERT TO authenticated WITH CHECK (public.is_active_user());


CREATE POLICY "courses read" ON public.courses FOR SELECT TO authenticated USING (public.is_active_user());


-- ═══ Row-level security: switched on for every table ═════════════════════════════════════


ALTER TABLE public.downloads ENABLE ROW LEVEL SECURITY;


-- ═══ Row-level security: policies ════════════════════════════════════════════════════════


CREATE POLICY "downloads read own" ON public.downloads FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.is_admin()));


-- ═══ Row-level security: switched on for every table ═════════════════════════════════════


ALTER TABLE public.exam_papers ENABLE ROW LEVEL SECURITY;


-- ═══ Row-level security: policies ════════════════════════════════════════════════════════


CREATE POLICY "file events read own" ON public.file_events FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.is_admin()));


-- ═══ Row-level security: switched on for every table ═════════════════════════════════════


ALTER TABLE public.file_events ENABLE ROW LEVEL SECURITY;


-- ═══ Row-level security: policies ════════════════════════════════════════════════════════


CREATE POLICY "folders delete" ON public.library_folders FOR DELETE TO authenticated USING (((created_by = auth.uid()) OR public.is_admin()));


CREATE POLICY "folders insert" ON public.library_folders FOR INSERT TO authenticated WITH CHECK (public.is_active_user());


CREATE POLICY "folders read" ON public.library_folders FOR SELECT TO authenticated USING (public.is_active_user());


CREATE POLICY "folders update" ON public.library_folders FOR UPDATE TO authenticated USING (((created_by = auth.uid()) OR public.is_admin())) WITH CHECK (((created_by = auth.uid()) OR public.is_admin()));


-- ═══ Row-level security: switched on for every table ═════════════════════════════════════


ALTER TABLE public.library_activity ENABLE ROW LEVEL SECURITY;


ALTER TABLE public.library_folders ENABLE ROW LEVEL SECURITY;


-- ═══ Row-level security: policies ════════════════════════════════════════════════════════


CREATE POLICY "limits admin update" ON public.app_limits FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


CREATE POLICY "limits read" ON public.app_limits FOR SELECT TO authenticated USING (public.is_active_user());


CREATE POLICY "notes delete" ON public.resources FOR DELETE TO authenticated USING (((uploaded_by = auth.uid()) OR public.is_admin()));


CREATE POLICY "notes insert" ON public.resources FOR INSERT TO authenticated WITH CHECK ((public.is_active_user() AND (uploaded_by = auth.uid())));


CREATE POLICY "notes read" ON public.resources FOR SELECT TO authenticated USING (public.is_active_user());


CREATE POLICY "notes update" ON public.resources FOR UPDATE TO authenticated USING (((uploaded_by = auth.uid()) OR public.is_admin())) WITH CHECK (((uploaded_by = auth.uid()) OR public.is_admin()));


-- ═══ Row-level security: switched on for every table ═════════════════════════════════════


ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;


-- ═══ Row-level security: policies ════════════════════════════════════════════════════════


CREATE POLICY "notifications admin insert" ON public.notifications FOR INSERT TO authenticated WITH CHECK (public.is_admin());


CREATE POLICY "notifications delete own" ON public.notifications FOR DELETE TO authenticated USING ((user_id = auth.uid()));


CREATE POLICY "notifications read own" ON public.notifications FOR SELECT TO authenticated USING ((user_id = auth.uid()));


CREATE POLICY "notifications update own" ON public.notifications FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));


CREATE POLICY "papers delete" ON public.exam_papers FOR DELETE TO authenticated USING (((uploaded_by = auth.uid()) OR public.is_admin()));


CREATE POLICY "papers insert" ON public.exam_papers FOR INSERT TO authenticated WITH CHECK ((public.is_active_user() AND (uploaded_by = auth.uid())));


CREATE POLICY "papers read" ON public.exam_papers FOR SELECT TO authenticated USING (public.is_active_user());


CREATE POLICY "papers update" ON public.exam_papers FOR UPDATE TO authenticated USING (((uploaded_by = auth.uid()) OR public.is_admin())) WITH CHECK (((uploaded_by = auth.uid()) OR public.is_admin()));


-- ═══ Row-level security: switched on for every table ═════════════════════════════════════


ALTER TABLE public.profile_contacts ENABLE ROW LEVEL SECURITY;


ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;


-- ═══ Row-level security: policies ════════════════════════════════════════════════════════


CREATE POLICY "profiles admin delete" ON public.profiles FOR DELETE TO authenticated USING (public.is_admin());


CREATE POLICY "profiles read" ON public.profiles FOR SELECT TO authenticated USING (((id = auth.uid()) OR public.is_active_user()));


CREATE POLICY "profiles update self or admin" ON public.profiles FOR UPDATE TO authenticated USING (((id = auth.uid()) OR public.is_admin())) WITH CHECK (((id = auth.uid()) OR public.is_admin()));


-- ═══ Row-level security: switched on for every table ═════════════════════════════════════


ALTER TABLE public.rate_hits ENABLE ROW LEVEL SECURITY;


ALTER TABLE public.registered_rollnos ENABLE ROW LEVEL SECURITY;


ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;


-- ═══ Row-level security: policies ════════════════════════════════════════════════════════


CREATE POLICY "rollnos admin" ON public.registered_rollnos TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


-- ═══ Row-level security: switched on for every table ═════════════════════════════════════


ALTER TABLE public.schedule ENABLE ROW LEVEL SECURITY;


-- ═══ Row-level security: policies ════════════════════════════════════════════════════════


CREATE POLICY "schedule delete" ON public.schedule FOR DELETE TO authenticated USING (public.is_active_user());


CREATE POLICY "schedule insert" ON public.schedule FOR INSERT TO authenticated WITH CHECK ((public.is_active_user() AND (user_id = auth.uid())));


CREATE POLICY "schedule read" ON public.schedule FOR SELECT TO authenticated USING (public.is_active_user());


CREATE POLICY "schedule update" ON public.schedule FOR UPDATE TO authenticated USING (public.is_active_user()) WITH CHECK (public.is_active_user());


CREATE POLICY "upload requests insert" ON public.upload_requests FOR INSERT TO authenticated WITH CHECK ((public.is_active_user() AND (user_id = auth.uid())));


CREATE POLICY "upload requests read" ON public.upload_requests FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.is_admin()));


CREATE POLICY "upload requests update" ON public.upload_requests FOR UPDATE TO authenticated USING (((user_id = auth.uid()) OR public.is_admin())) WITH CHECK (((user_id = auth.uid()) OR public.is_admin()));


-- ═══ Row-level security: switched on for every table ═════════════════════════════════════


ALTER TABLE public.upload_requests ENABLE ROW LEVEL SECURITY;


-- ═══ Privileges ══════════════════════════════════════════════════════════════════════════

-- Row-level security decides which rows a member sees. These grants decide which roles may
-- touch a table or call a function at all: "anon" is a visitor who is not signed in,
-- "authenticated" is a signed-in member, "service_role" is the app's own server.

revoke all on table
  public.admin_audit_logs,
  public.app_limits,
  public.courses,
  public.downloads,
  public.exam_papers,
  public.file_events,
  public.library_activity,
  public.library_folders,
  public.notifications,
  public.profile_contacts,
  public.profiles,
  public.rate_hits,
  public.registered_rollnos,
  public.resources,
  public.schedule,
  public.upload_requests
from public, anon, authenticated, service_role;

grant all on table
  public.admin_audit_logs,
  public.app_limits,
  public.courses,
  public.downloads,
  public.exam_papers,
  public.file_events,
  public.library_activity,
  public.library_folders,
  public.notifications,
  public.profile_contacts,
  public.profiles,
  public.rate_hits,
  public.registered_rollnos,
  public.resources,
  public.schedule,
  public.upload_requests
to anon;

grant all on table
  public.admin_audit_logs,
  public.app_limits,
  public.courses,
  public.downloads,
  public.exam_papers,
  public.file_events,
  public.library_activity,
  public.library_folders,
  public.notifications,
  public.profile_contacts,
  public.profiles,
  public.rate_hits,
  public.registered_rollnos,
  public.resources,
  public.schedule,
  public.upload_requests
to authenticated;

grant all on table
  public.admin_audit_logs,
  public.app_limits,
  public.courses,
  public.downloads,
  public.exam_papers,
  public.file_events,
  public.library_activity,
  public.library_folders,
  public.notifications,
  public.profile_contacts,
  public.profiles,
  public.rate_hits,
  public.registered_rollnos,
  public.resources,
  public.schedule,
  public.upload_requests
to service_role;

revoke all on sequence
  public.downloads_id_seq,
  public.file_events_id_seq,
  public.library_activity_id_seq
from public, anon, authenticated, service_role;

grant all on sequence
  public.downloads_id_seq,
  public.file_events_id_seq,
  public.library_activity_id_seq
to anon;

grant all on sequence
  public.downloads_id_seq,
  public.file_events_id_seq,
  public.library_activity_id_seq
to authenticated;

grant all on sequence
  public.downloads_id_seq,
  public.file_events_id_seq,
  public.library_activity_id_seq
to service_role;

revoke all on function
  public.admin_update_user_role(target_user_id uuid, new_role text),
  public.admin_update_user_status(target_user_id uuid, new_status text),
  public.audit_hard_deletes(),
  public.audit_profile_changes(),
  public.check_file_url(p_url text, p_kind text, p_owner uuid, p_preview boolean),
  public.consume_file_quota(p_kind text, p_id uuid, p_action text),
  public.consume_large_grant(p_size bigint),
  public.current_semester(p_batch_year integer, p_on date),
  public.folder_name(p_id uuid),
  public.get_admin_stats(),
  public.get_orphan_users(),
  public.guard_library_folder(),
  public.guard_library_row(),
  public.guard_upload_request(),
  public.has_large_upload_grant(),
  public.hit_rate_limit(p_key text, p_max integer, p_window_seconds integer),
  public.is_active_user(),
  public.is_admin(),
  public.ist_time(p_at timestamp with time zone),
  public.library_facets(p_kind text),
  public.library_tree(p_kind text),
  public.log_library_activity(),
  public.move_library_item(p_kind text, p_id uuid, p_course text, p_folder uuid, p_semester integer),
  public.my_quota(),
  public.my_sessions(),
  public.notify_profile_approval(),
  public.notify_semester_of_upload(),
  public.notify_upload_request(),
  public.prevent_role_status_self_change(),
  public.protect_profile_columns(),
  public.record_download(p_kind text, p_id uuid),
  public.repair_user(target_user_id uuid),
  public.revoke_my_session(p_id uuid),
  public.session_alive(),
  public.storage_upload_allowed(),
  public.stored_file_size(p_url text),
  public.sync_bucket_limits(),
  public.tags_text(p_tags text[]),
  public.update_updated_at_column()
from public, anon, authenticated, service_role;

-- Signed-in members and the server

grant execute on function
  public.admin_update_user_role(target_user_id uuid, new_role text),
  public.admin_update_user_status(target_user_id uuid, new_status text),
  public.check_file_url(p_url text, p_kind text, p_owner uuid, p_preview boolean),
  public.consume_file_quota(p_kind text, p_id uuid, p_action text),
  public.consume_large_grant(p_size bigint),
  public.folder_name(p_id uuid),
  public.get_admin_stats(),
  public.get_orphan_users(),
  public.has_large_upload_grant(),
  public.library_facets(p_kind text),
  public.library_tree(p_kind text),
  public.move_library_item(p_kind text, p_id uuid, p_course text, p_folder uuid, p_semester integer),
  public.my_quota(),
  public.my_sessions(),
  public.record_download(p_kind text, p_id uuid),
  public.repair_user(target_user_id uuid),
  public.revoke_my_session(p_id uuid),
  public.storage_upload_allowed(),
  public.stored_file_size(p_url text)
to authenticated, service_role;

-- Open to every role: helpers the access rules and triggers call, and trigger functions (which cannot be called directly)

grant execute on function
  public.audit_hard_deletes(),
  public.audit_profile_changes(),
  public.current_semester(p_batch_year integer, p_on date),
  public.guard_library_folder(),
  public.guard_library_row(),
  public.guard_upload_request(),
  public.is_active_user(),
  public.is_admin(),
  public.ist_time(p_at timestamp with time zone),
  public.log_library_activity(),
  public.notify_profile_approval(),
  public.notify_semester_of_upload(),
  public.notify_upload_request(),
  public.prevent_role_status_self_change(),
  public.protect_profile_columns(),
  public.session_alive(),
  public.sync_bucket_limits(),
  public.tags_text(p_tags text[]),
  public.update_updated_at_column()
to public, anon, authenticated, service_role;

-- The server only

grant execute on function
  public.hit_rate_limit(p_key text, p_max integer, p_window_seconds integer)
to service_role;


-- ═══ Storage: buckets and who may read and write files ═══════════════════════════════════

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('banners', 'banners', true, 4194304, array['image/jpeg', 'image/png', 'image/webp']),
  ('large_files', 'large_files', false, 52428800, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'text/plain']),
  ('past_papers', 'past_papers', false, 52428800, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('resources', 'resources', false, 52428800, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'text/plain'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "large file upload" on storage.objects;
create policy "large file upload" on storage.objects for insert to authenticated
  with check (((bucket_id = 'large_files'::text) AND (owner = auth.uid()) AND ((storage.foldername(name))[1] = (auth.uid())::text) AND public.has_large_upload_grant() AND public.storage_upload_allowed()));

drop policy if exists "library delete" on storage.objects;
create policy "library delete" on storage.objects for delete to authenticated
  using (((bucket_id = ANY (ARRAY['past_papers'::text, 'resources'::text, 'large_files'::text])) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR (owner = auth.uid()) OR public.is_admin())));

drop policy if exists "library read own" on storage.objects;
create policy "library read own" on storage.objects for select to authenticated
  using (((bucket_id = ANY (ARRAY['past_papers'::text, 'resources'::text, 'large_files'::text])) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR (owner = auth.uid()) OR public.is_admin())));

drop policy if exists "library update" on storage.objects;
create policy "library update" on storage.objects for update to authenticated
  using (((bucket_id = ANY (ARRAY['past_papers'::text, 'resources'::text, 'large_files'::text])) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR (owner = auth.uid()) OR public.is_admin())));

drop policy if exists "library upload" on storage.objects;
create policy "library upload" on storage.objects for insert to authenticated
  with check (((bucket_id = ANY (ARRAY['past_papers'::text, 'resources'::text])) AND public.is_active_user() AND (owner = auth.uid()) AND ((storage.foldername(name))[1] = (auth.uid())::text) AND public.storage_upload_allowed()));

drop policy if exists "profile images delete" on storage.objects;
create policy "profile images delete" on storage.objects for delete to authenticated
  using (((bucket_id = ANY (ARRAY['avatars'::text, 'banners'::text])) AND ((owner = auth.uid()) OR public.is_admin())));

drop policy if exists "profile images read" on storage.objects;
create policy "profile images read" on storage.objects for select to authenticated
  using ((bucket_id = ANY (ARRAY['avatars'::text, 'banners'::text])));

drop policy if exists "profile images update" on storage.objects;
create policy "profile images update" on storage.objects for update to authenticated
  using (((bucket_id = ANY (ARRAY['avatars'::text, 'banners'::text])) AND ((owner = auth.uid()) OR public.is_admin())));

drop policy if exists "profile images upload" on storage.objects;
create policy "profile images upload" on storage.objects for insert to authenticated
  with check (((bucket_id = ANY (ARRAY['avatars'::text, 'banners'::text])) AND (storage.filename(name) ~~ ((auth.uid())::text || '%'::text))));


-- ═══ Live notifications ══════════════════════════════════════════════════════════════════

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname || '.' || tablename = 'public.notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;


-- ═══ The nightly clean-up job ════════════════════════════════════════════════════════════

select cron.unschedule(jobid) from cron.job where jobname = 'chemsage-prune';
select cron.schedule('chemsage-prune', '17 3 * * *', $job$
      delete from public.notifications where (read and created_at < now() - interval '30 days') or created_at < now() - interval '120 days';
      delete from public.admin_audit_logs where created_at < now() - interval '400 days';
      delete from public.file_events where at < now() - interval '3 days';
      delete from public.rate_hits where at < now() - interval '2 days';
      delete from public.library_activity where at < now() - interval '400 days';
      delete from public.upload_requests where status <> 'pending' and created_at < now() - interval '90 days';
      update public.upload_requests set status = 'cancelled' where status = 'approved' and expires_at < now();
    $job$);


-- ═══ Settings ════════════════════════════════════════════════════════════════════════════

-- One row holds the fair-use limits and upload sizes; the defaults are in the table above.
-- (Inserting it also sets the buckets' size limits to match.)
insert into public.app_limits (id) values (true) on conflict (id) do nothing;

commit;

-- After the first person has signed up, make them the admin (use their roll number):
--   update public.profiles set role = 'admin', status = 'active' where roll_no = 'CY00X000';
