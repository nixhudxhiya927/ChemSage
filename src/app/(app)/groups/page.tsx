"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorBlock, LockedScreen } from "@/components/ui/Feedback";
import { PageHeader, Segmented } from "@/components/ui/Kit";
import { useNewIntent } from "@/lib/intent";
import { createClientComponentClient } from "@/lib/supabase";
import type { Room } from "@/lib/types";
import { clockTime, slugify } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { CirclePanelSkeleton, DiscoverCirclePanel, JoinedCirclePanel } from "./_components/CirclePanels";
import { CreateCircleDialog, type NewCircle } from "./_components/CreateCircleDialog";
import {
  firstName,
  isDirectRoom,
  TRANSITION_CSS,
  whenInSentence,
  withTransition,
  type Circle,
  type CirclePerson,
} from "./_components/circles";

const supabase = createClientComponentClient();

type LoadState = "loading" | "ready" | "error";
type DiscoverSort = "members" | "newest";

interface LatestPost {
  roomId: string;
  senderName: string;
  at: string;
}

type MemberRow = { room_id: string; user_id: string; profiles: CirclePerson | null };
type PostRow = { id: string; room_id: string; sender_id: string; created_at: string };

/** The latest post in a circle, and the latest one written by someone other than you. */
async function fetchPosts(roomId: string, meId: string) {
  const { data } = await supabase
    .from("messages")
    .select("id, room_id, sender_id, created_at")
    .eq("room_id", roomId)
    .order("created_at", { ascending: false })
    .limit(20);
  const rows = (Array.isArray(data) ? data : []) as PostRow[];
  return { last: rows[0] ?? null, lastByOthers: rows.find((row) => row.sender_id !== meId) ?? null };
}

export default function StudyCirclesPage() {
  const { profile } = useAuth();
  const meId = profile?.id;
  const active = profile?.status === "active";

  const [circles, setCircles] = useState<Circle[]>([]);
  const [joined, setJoined] = useState<Set<string>>(new Set());
  const [latest, setLatest] = useState<LatestPost | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [sort, setSort] = useState<DiscoverSort>("members");
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [showCreate, setShowCreate] = useState(false);
  useNewIntent(() => setShowCreate(true));

  /* ─── Load: memberships, circles, their people and the latest posts ─── */
  useEffect(() => {
    if (!meId || !active) return;
    let live = true;

    const load = async () => {
      const mine = await supabase.from("room_members").select("room_id").eq("user_id", meId);
      if (mine.error) {
        if (live) setState("error");
        return;
      }
      const myRoomIds = (Array.isArray(mine.data) ? mine.data : []).map((row) => String(row.room_id));

      const [publicRooms, privateRooms] = await Promise.all([
        supabase.from("rooms").select("*").eq("is_public", true).neq("id", "global").order("created_at", { ascending: false }),
        myRoomIds.length
          ? supabase.from("rooms").select("*").eq("is_public", false).in("id", myRoomIds)
          : Promise.resolve({ data: [] as Room[], error: null }),
      ]);
      if (publicRooms.error) {
        if (live) setState("error");
        return;
      }
      const rooms = [
        ...((publicRooms.data ?? []) as Room[]),
        // Private circles you belong to; direct chats are rooms too and never show here
        ...((privateRooms.data ?? []) as Room[]).filter((room) => !isDirectRoom(room)),
      ];
      const ids = rooms.map((room) => room.id);

      const { data: memberData, error: memberError } = ids.length
        ? await supabase.from("room_members").select("room_id, user_id, profiles:user_id(id, name, avatar_url)").in("room_id", ids)
        : { data: [], error: null };
      if (memberError) {
        if (live) setState("error");
        return;
      }
      const byRoom = new Map<string, CirclePerson[]>();
      for (const row of (Array.isArray(memberData) ? memberData : []) as unknown as MemberRow[]) {
        const person: CirclePerson = row.profiles ?? { id: row.user_id, name: "Classmate" };
        byRoom.set(row.room_id, [...(byRoom.get(row.room_id) ?? []), person]);
      }

      const joinedIds = ids.filter((id) => myRoomIds.includes(id));
      const posts = await Promise.all(joinedIds.map((id) => fetchPosts(id, meId)));
      const lastPost = new Map(joinedIds.map((id, index) => [id, posts[index].last?.created_at ?? null]));

      // The finding: the newest post by someone else, in a circle you joined
      const newest = posts
        .map((post) => post.lastByOthers)
        .filter((post): post is PostRow => Boolean(post))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      let latestPost: LatestPost | null = null;
      if (newest) {
        let senderName = byRoom.get(newest.room_id)?.find((person) => person.id === newest.sender_id)?.name;
        if (!senderName) {
          const { data: sender } = await supabase.from("profiles").select("id, name").eq("id", newest.sender_id).maybeSingle();
          senderName = (sender as { name?: string } | null)?.name;
        }
        latestPost = { roomId: newest.room_id, senderName: firstName(senderName), at: newest.created_at };
      }

      if (!live) return;
      setCircles(rooms.map((room) => ({ ...room, members: byRoom.get(room.id) ?? [], lastPostAt: lastPost.get(room.id) ?? null })));
      setJoined(new Set(joinedIds));
      setLatest(latestPost);
      setLoadedAt(clockTime(new Date()));
      setState("ready");
    };

    void load();
    return () => {
      live = false;
    };
  }, [meId, active, reloadKey]);

  const retry = () => {
    setState("loading");
    setReloadKey((key) => key + 1);
  };

  /* ─── Sections ─── */
  const yours = useMemo(
    () =>
      circles
        .filter((circle) => joined.has(circle.id))
        // Latest activity first: the last post, or the day a quiet circle was made
        .sort((a, b) => (b.lastPostAt ?? b.created_at ?? "").localeCompare(a.lastPostAt ?? a.created_at ?? "")),
    [circles, joined],
  );
  const discover = useMemo(
    () =>
      circles
        .filter((circle) => !joined.has(circle.id) && circle.is_public)
        .sort((a, b) =>
          sort === "members"
            ? b.members.length - a.members.length || (b.created_at ?? "").localeCompare(a.created_at ?? "")
            : (b.created_at ?? "").localeCompare(a.created_at ?? ""),
        ),
    [circles, joined, sort],
  );

  /** One finding under the title, computed from the rows: the latest post by someone else. */
  const finding = useMemo(() => {
    if (!loadedAt) return null;
    const room = latest ? circles.find((circle) => circle.id === latest.roomId) : undefined;
    if (latest && room) return `${latest.senderName} posted in ${room.name} ${whenInSentence(latest.at)}.`;
    if (yours.length) return `You are in ${yours.length} of ${circles.length} circles.`;
    if (discover.length) return `${discover.length} ${discover.length === 1 ? "circle is" : "circles are"} open to join.`;
    return "There are no circles yet.";
  }, [loadedAt, latest, circles, yours.length, discover.length]);

  /* ─── Join and leave: the panel moves between sections as one object ─── */
  const me: CirclePerson | null = profile ? { id: profile.id, name: profile.name, avatar_url: profile.avatar_url } : null;

  const markPending = (id: string, on: boolean) =>
    setPending((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const moveIn = (circle: Circle, person: CirclePerson) =>
    withTransition(() => {
      setJoined((current) => new Set(current).add(circle.id));
      setCircles((current) =>
        current.map((item) =>
          item.id === circle.id && !item.members.some((member) => member.id === person.id) ? { ...item, members: [...item.members, person] } : item,
        ),
      );
    });

  const moveOut = (circle: Circle, personId: string) =>
    withTransition(() => {
      setJoined((current) => {
        const next = new Set(current);
        next.delete(circle.id);
        return next;
      });
      setCircles((current) =>
        current.map((item) => (item.id === circle.id ? { ...item, members: item.members.filter((member) => member.id !== personId) } : item)),
      );
    });

  const leave = async (circle: Circle) => {
    if (!me) return;
    moveOut(circle, me.id);
    const { error } = await supabase.from("room_members").delete().eq("room_id", circle.id).eq("user_id", me.id);
    if (error) {
      moveIn(circle, me);
      toast.error(`Couldn't leave ${circle.name}.`, { description: error.message });
    }
  };

  const join = async (circle: Circle) => {
    if (!me || pending.has(circle.id)) return;
    markPending(circle.id, true);
    moveIn(circle, me);
    const { error } = await supabase.from("room_members").insert({ room_id: circle.id, user_id: me.id });
    markPending(circle.id, false);
    if (error) {
      moveOut(circle, me.id);
      toast.error(`Couldn't join ${circle.name}.`, { description: error.message });
      return;
    }
    toast(`Joined ${circle.name}.`, { duration: 5000, action: { label: "Undo", onClick: () => void leave(circle) } });
    // Posts become readable once you are a member: fill in the last post time
    const { last } = await fetchPosts(circle.id, me.id);
    if (last) setCircles((current) => current.map((item) => (item.id === circle.id ? { ...item, lastPostAt: last.created_at } : item)));
  };

  /* ─── Create ─── */
  const removeCreated = async (circle: Circle) => {
    if (!me) return;
    withTransition(() => setCircles((current) => current.filter((item) => item.id !== circle.id)));
    const { error } = await supabase.from("rooms").delete().eq("id", circle.id).eq("created_by", me.id);
    if (error) {
      withTransition(() => setCircles((current) => [circle, ...current]));
      toast.error(`Couldn't remove ${circle.name}.`, { description: error.message });
    }
  };

  const create = async (values: NewCircle): Promise<string | null> => {
    if (!me) return "Sign in again to create a circle.";
    const { data, error } = await supabase
      .from("rooms")
      .insert({
        id: slugify(values.name),
        name: values.name,
        location: values.subject || null,
        contact_info: values.description || null,
        created_by: me.id,
        is_public: values.isPublic,
      })
      .select();
    if (error) {
      return error.code === "23505" ? `A circle called ${values.name} already exists. Pick another name.` : `Couldn't create the circle. ${error.message}`;
    }
    const inserted = Array.isArray(data) ? (data[0] as Room | undefined) : undefined;
    if (!inserted) return "Couldn't create the circle. Try again.";

    const { error: memberError } = await supabase.from("room_members").insert({ room_id: inserted.id, user_id: me.id });
    const circle: Circle = { ...inserted, members: memberError ? [] : [me], lastPostAt: null };
    setShowCreate(false);
    withTransition(() => {
      setCircles((current) => [circle, ...current]);
      if (!memberError) setJoined((current) => new Set(current).add(circle.id));
    });
    toast(`Created ${circle.name}.`, { duration: 5000, action: { label: "Undo", onClick: () => void removeCreated(circle) } });
    return null;
  };

  /* ─── Render ─── */
  if (profile && !active) {
    return <LockedScreen title="Study Circles locked" description="Only approved accounts can join circles. You'll get in as soon as an admin approves you." />;
  }

  const hasData = Boolean(loadedAt);
  const loading = !profile || (state === "loading" && !hasData);
  const failed = state === "error";
  const lastUpdated = loadedAt ?? undefined;
  const findingBar = (
    <span aria-hidden="true" className="inline-block h-3.5 w-72 max-w-full animate-skeleton rounded-[var(--radius-bar)] bg-[var(--rule)] align-middle motion-reduce:animate-none" />
  );

  return (
    <div>
      <style>{TRANSITION_CSS}</style>

      <PageHeader
        title="Study Circles"
        finding={finding ?? (loading ? findingBar : undefined)}
        actions={
          <Button variant="primary" onClick={() => setShowCreate(true)} disabled={!profile}>
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
            Create circle
          </Button>
        }
      />

      {/* Your circles: 6 + 6, stacking once a panel would fall under 340px */}
      <section aria-labelledby="your-circles" className="@container">
        <div className="mb-3 flex min-h-6 items-center gap-2" style={{ viewTransitionName: "circles-yours-head" }}>
          <h2 id="your-circles" className="text-h2">
            Your circles
          </h2>
          {hasData ? <span className="pill tabular">{yours.length}</span> : null}
        </div>
        {failed ? <ErrorBlock what="your circles" lastUpdated={lastUpdated} onRetry={retry} className="mb-3" /> : null}
        {loading ? (
          <div className="grid gap-4 @min-[700px]:grid-cols-2">
            <CirclePanelSkeleton />
            <CirclePanelSkeleton />
          </div>
        ) : yours.length ? (
          <div className="grid gap-4 @min-[700px]:grid-cols-2">
            {yours.map((circle) => (
              <JoinedCirclePanel key={circle.id} circle={circle} />
            ))}
          </div>
        ) : !failed ? (
          <EmptyState
            title="You are not in a circle yet."
            description={discover.length ? "Join one from Discover below." : undefined}
            action={
              discover.length ? undefined : (
                <Button variant="secondary" size="sm" className="-my-1.5" onClick={() => setShowCreate(true)}>
                  Create circle
                </Button>
              )
            }
          />
        ) : null}
      </section>

      {/* Discover: 4 + 4 + 4; two across with the odd one out full width on a tablet */}
      <section aria-labelledby="discover-circles" className="@container mt-8">
        <div className="mb-3 flex min-h-6 flex-wrap items-center justify-between gap-x-4 gap-y-2" style={{ viewTransitionName: "circles-discover-head" }}>
          <div className="flex items-center gap-2">
            <h2 id="discover-circles" className="text-h2">
              Discover
            </h2>
            {hasData ? <span className="pill tabular">{discover.length}</span> : null}
          </div>
          {discover.length > 1 ? (
            <Segmented
              label="Sort circles"
              value={sort}
              onChange={setSort}
              options={[
                { value: "members", label: "Most members" },
                { value: "newest", label: "Newest" },
              ]}
              className="-my-2.5"
            />
          ) : null}
        </div>
        {failed ? <ErrorBlock what="circles to join" lastUpdated={lastUpdated} onRetry={retry} className="mb-3" /> : null}
        {loading ? (
          <div className="grid gap-4 @min-[700px]:grid-cols-2 @min-[1052px]:grid-cols-3">
            <CirclePanelSkeleton withAction />
            <CirclePanelSkeleton withAction />
            <div className="@min-[700px]:col-span-2 @min-[1052px]:col-span-1">
              <CirclePanelSkeleton withAction />
            </div>
          </div>
        ) : discover.length ? (
          <div className="grid gap-4 @min-[700px]:grid-cols-2 @min-[1052px]:grid-cols-3">
            {discover.map((circle) => (
              <div
                key={circle.id}
                className="grid @min-[700px]:[&:nth-child(odd):last-child]:col-span-2 @min-[1052px]:[&:nth-child(odd):last-child]:col-span-1"
              >
                <DiscoverCirclePanel circle={circle} joining={pending.has(circle.id)} onJoin={() => void join(circle)} />
              </div>
            ))}
          </div>
        ) : !failed ? (
          yours.length ? (
            <EmptyState
              title="You are in every circle."
              action={
                <Button variant="secondary" size="sm" className="-my-1.5" onClick={() => setShowCreate(true)}>
                  Create circle
                </Button>
              }
            />
          ) : (
            <EmptyState title="There are no circles to join yet." />
          )
        ) : null}
      </section>

      <CreateCircleDialog open={showCreate} onClose={() => setShowCreate(false)} onCreate={create} />
    </div>
  );
}
