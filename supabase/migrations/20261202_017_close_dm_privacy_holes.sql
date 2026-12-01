-- ═══════════════════════════════════════════════════════════════════════════
-- ChemSAGE 017: close direct-message privacy holes
-- Date: 2026-12-02
--
-- Before this migration, any approved student could read anyone's direct
-- messages:
--
--   1. A DM room id is the two user ids joined with "-", and user ids are
--      readable by every active user, so any DM room id can be computed.
--   2. "room_members self join" let an active user insert a membership for
--      themselves in ANY room, and "messages read joined rooms" lets members
--      read the room. Joining someone else's DM exposed the whole history and,
--      through Realtime, every new message.
--   3. "rooms active create" accepted any id, so a third person could create
--      the DM room for two classmates before they first spoke, then join it.
--
-- After this migration a DM room (id shaped "<uuid>-<uuid>") can only be
-- created, joined, read, written and cleared by the two people in its id.
-- Public study circles and the global channel behave exactly as before.
--
-- Run once in the Supabase SQL editor. It is safe to run more than once.
-- ═══════════════════════════════════════════════════════════════════════════

begin;

-- ─── Helpers ───────────────────────────────────────────────────────────────

-- True when the id has the direct-message shape "<uuid>-<uuid>".
create or replace function public.is_dm_room_id(room_id text)
returns boolean
language sql
immutable
as $$
  select coalesce(
    room_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
    false
  )
$$;

-- True when the signed-in user is one of the two people named in a DM room id.
create or replace function public.is_dm_participant(room_id text)
returns boolean
language sql
stable
as $$
  select public.is_dm_room_id(room_id)
     and auth.uid() is not null
     and auth.uid()::text in (substring(room_id from 1 for 36), substring(room_id from 38 for 36))
$$;

-- True when user_id is one of the two people named in a DM room id.
create or replace function public.is_dm_member_of(room_id text, user_id uuid)
returns boolean
language sql
immutable
as $$
  select public.is_dm_room_id(room_id)
     and user_id::text in (substring(room_id from 1 for 36), substring(room_id from 38 for 36))
$$;

-- ─── rooms ─────────────────────────────────────────────────────────────────

-- A DM-shaped room must be private and created by one of its two participants.
drop policy if exists "rooms active create" on public.rooms;
create policy "rooms active create" on public.rooms
for insert with check (
  public.is_active_user()
  and created_by = auth.uid()
  and (
    not public.is_dm_room_id(id)
    or (is_public = false and public.is_dm_participant(id))
  )
);

-- "Clear chat for both sides": either participant may delete their DM room.
drop policy if exists "rooms delete dm both sides" on public.rooms;
create policy "rooms delete dm both sides" on public.rooms
for delete to authenticated using (
  public.is_active_user() and public.is_dm_participant(id)
);

-- ─── room_members ──────────────────────────────────────────────────────────

-- Who belongs to which DM is private to the two participants (and admins).
-- Circle memberships stay visible to every active user, as before.
drop policy if exists "room_members see joined rooms" on public.room_members;
create policy "room_members see joined rooms" on public.room_members
for select using (
  public.is_active_user()
  and (
    not public.is_dm_room_id(room_id)
    or public.is_dm_participant(room_id)
    or public.is_admin()
  )
);

-- Join a public circle yourself.
drop policy if exists "room_members self join" on public.room_members;
create policy "room_members self join" on public.room_members
for insert with check (
  public.is_active_user()
  and user_id = auth.uid()
  and not public.is_dm_room_id(room_id)
  and exists (select 1 from public.rooms r where r.id = room_id and r.is_public = true)
);

-- A circle's creator may add people to it.
drop policy if exists "room_members creator adds" on public.room_members;
create policy "room_members creator adds" on public.room_members
for insert with check (
  public.is_active_user()
  and not public.is_dm_room_id(room_id)
  and exists (select 1 from public.rooms r where r.id = room_id and r.created_by = auth.uid())
);

-- Either DM participant may add either participant (opening a chat adds both),
-- and nobody else can be added to a DM.
drop policy if exists "room_members allow dm join" on public.room_members;
create policy "room_members allow dm join" on public.room_members
for insert to authenticated with check (
  public.is_active_user()
  and public.is_dm_participant(room_id)
  and public.is_dm_member_of(room_id, user_id)
);

-- Remove any membership that a third person slipped into a DM room.
delete from public.room_members rm
where public.is_dm_room_id(rm.room_id)
  and not public.is_dm_member_of(rm.room_id, rm.user_id);

-- ─── messages ──────────────────────────────────────────────────────────────

-- Read: the global channel, or a room you belong to. For a DM, membership is
-- not enough on its own: you must also be one of the two people in its id.
drop policy if exists "messages read joined rooms" on public.messages;
create policy "messages read joined rooms" on public.messages
for select using (
  public.is_active_user()
  and (
    messages.room_id = 'global'
    or (
      exists (
        select 1 from public.room_members rm
        where rm.room_id = messages.room_id and rm.user_id = auth.uid()
      )
      and (not public.is_dm_room_id(messages.room_id) or public.is_dm_participant(messages.room_id))
    )
  )
);

drop policy if exists "messages insert own" on public.messages;
create policy "messages insert own" on public.messages
for insert with check (
  public.is_active_user()
  and sender_id = auth.uid()
  and (
    messages.room_id = 'global'
    or (
      exists (
        select 1 from public.room_members rm
        where rm.room_id = messages.room_id and rm.user_id = auth.uid()
      )
      and (not public.is_dm_room_id(messages.room_id) or public.is_dm_participant(messages.room_id))
    )
  )
);

-- "Clear chat for both sides": only the two participants, only DM rooms.
drop policy if exists "messages delete dm both sides" on public.messages;
create policy "messages delete dm both sides" on public.messages
for delete to authenticated using (
  public.is_active_user() and public.is_dm_participant(room_id)
);

commit;
