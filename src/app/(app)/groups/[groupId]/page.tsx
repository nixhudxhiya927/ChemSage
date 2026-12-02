"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, EllipsisVertical, LogOut, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { ChatComposer } from "@/components/chat/ChatParts";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { EmptyState, ErrorBlock, LockedScreen } from "@/components/ui/Feedback";
import { SampleNotice, UnderlineTabs } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { courseShort } from "@/lib/labels";
import { createClientComponentClient } from "@/lib/supabase";
import type { ChatMessage, ResourceItem, Room } from "@/lib/types";
import { clockTime, cn } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { CircleSide, type BlockState } from "../_components/CircleSide";
import { CircleThread, ThreadSkeleton } from "../_components/CircleThread";
import { courseCodeOf, circleBlurb, membersLabel, type CirclePerson, type ThreadMessage } from "../_components/circles";
import { Menu, type MenuAction } from "../_components/Menu";
import { SideSheet } from "../_components/SideSheet";

const supabase = createClientComponentClient();
const PROFILE_FIELDS = "id, name, roll_no, programme, batch_year, avatar_url";

/* Above 1100px the side column sits beside the thread; below it opens as a sheet. */
const WIDE = "(min-width: 1101px)";
const subscribeWide = (onChange: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const useWide = () =>
  useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE).matches,
    () => true,
  );

type RoomState = "loading" | "ready" | "missing" | "error";
type Channel = "general" | "pinned";
type MemberRow = { user_id: string; last_read_at?: string | null; profiles: CirclePerson | null };
type Sender = ChatMessage["sender"];

const bar = "block animate-skeleton rounded-[var(--radius-bar)] bg-[var(--rule)] motion-reduce:animate-none";

function typingSentence(names: string[]) {
  if (!names.length) return "";
  if (names.length === 1) return `${names[0]} is typing`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing`;
  return `${names.length} people are typing`;
}

function BackLink() {
  return (
    <ButtonLink href="/groups" variant="ghost" aria-label="Back to Study Circles" title="Back to Study Circles" className="w-11 px-0!">
      <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
    </ButtonLink>
  );
}

export default function CirclePage() {
  const { groupId } = useParams<{ groupId: string }>();
  const router = useRouter();
  const { profile } = useAuth();
  const meId = profile?.id;
  const meName = profile?.name;
  const active = profile?.status === "active";
  const wide = useWide();
  const sideHeadingId = useId();

  /* ─── Data ─── */
  const [room, setRoom] = useState<Room | null>(null);
  const [roomState, setRoomState] = useState<RoomState>("loading");
  const [members, setMembers] = useState<CirclePerson[]>([]);
  const [membersState, setMembersState] = useState<BlockState>("loading");
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [messagesState, setMessagesState] = useState<BlockState>("loading");
  const [files, setFiles] = useState<ResourceItem[]>([]);
  const [filesState, setFilesState] = useState<BlockState>("loading");
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  /** When you last read this circle, as it stood before this visit marked it read */
  const [readMark, setReadMark] = useState<{ roomId: string; at: string | null } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  /* ─── View ─── */
  const [channel, setChannel] = useState<Channel>("general");
  const [inputText, setInputText] = useState("");
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [sideHidden, setSideHidden] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sideMoved, setSideMoved] = useState(false);
  const [confirm, setConfirm] = useState<"leave" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [joining, setJoining] = useState(false);

  const scrollRef = useRef<HTMLElement>(null);
  const atBottom = useRef(true);
  const membersButtonRef = useRef<HTMLButtonElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const presenceRef = useRef<RealtimeChannel | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesRef = useRef<ThreadMessage[]>([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  /* ─── Load: the circle, its members, its thread and its course's files ─── */
  useEffect(() => {
    if (!meId || !groupId || !active) return;
    let live = true;

    const load = async () => {
      const { data: roomData, error: roomError } = await supabase.from("rooms").select("*").eq("id", groupId).maybeSingle();
      if (!live) return;
      if (roomError) {
        setRoomState("error");
        return;
      }
      if (!roomData) {
        setRoomState("missing");
        return;
      }
      const circle = roomData as Room;
      setRoom(circle);
      setRoomState("ready");

      // Members
      const memberRes = await supabase.from("room_members").select(`user_id, last_read_at, profiles:user_id(${PROFILE_FIELDS})`).eq("room_id", groupId);
      if (!live) return;
      const people = ((Array.isArray(memberRes.data) ? memberRes.data : []) as unknown as MemberRow[])
        .map((row) => row.profiles)
        .filter((person): person is CirclePerson => Boolean(person));
      if (memberRes.error) {
        setMembersState("error");
      } else {
        setMembers(people);
        setMembersState("ready");
      }
      const isMember = Boolean(memberRes.error) || people.some((person) => person.id === meId);
      const myRow = ((Array.isArray(memberRes.data) ? memberRes.data : []) as unknown as MemberRow[]).find((row) => row.user_id === meId);
      // Only the first load of a visit sets the mark; later loads read the time this visit wrote
      setReadMark((current) => (current?.roomId === groupId ? current : { roomId: groupId, at: myRow?.last_read_at ?? null }));

      // Thread: only members can read a circle's posts
      if (isMember) {
        const { data: rows, error: messagesError } = await supabase
          .from("messages")
          .select("*")
          .eq("room_id", groupId)
          .order("created_at", { ascending: true })
          .limit(150);
        if (!live) return;
        if (messagesError) {
          setMessagesState("error");
        } else {
          const list = (Array.isArray(rows) ? rows : []) as ChatMessage[];
          const known = new Map<string, CirclePerson>(people.map((person) => [person.id, person]));
          const unknown = [...new Set(list.map((row) => row.sender_id))].filter((id) => !known.has(id));
          if (unknown.length) {
            const { data: senders } = await supabase.from("profiles").select(PROFILE_FIELDS).in("id", unknown);
            for (const sender of (Array.isArray(senders) ? senders : []) as CirclePerson[]) known.set(sender.id, sender);
          }
          if (!live) return;
          setMessages((current) => [
            ...list.map((row) => ({ ...row, sender: known.get(row.sender_id) as Sender })),
            // A bubble still sending (or that failed) stays across a refresh
            ...current.filter((message) => message._status),
          ]);
          setMessagesState("ready");
        }
      } else {
        setMessages([]);
        setMessagesState("ready");
      }

      // Recent files: shared to this circle, or from its course (or subject)
      const code = courseCodeOf(circle);
      const latestFiles = (column: string, value: string) =>
        supabase.from("resources").select("*").eq(column, value).order("created_at", { ascending: false }).limit(8);
      const [byRoom, byCourse] = await Promise.all([
        latestFiles("room_id", groupId),
        code ? latestFiles("course_code", code) : circle.location ? latestFiles("subject", circle.location) : Promise.resolve({ data: [], error: null }),
      ]);
      if (!live) return;
      if (byRoom.error && byCourse.error) {
        setFilesState("error");
      } else {
        const unique = new Map<string, ResourceItem>();
        for (const file of [...(byRoom.data ?? []), ...(byCourse.data ?? [])] as ResourceItem[]) {
          if (file.status !== "deleted") unique.set(file.id, file);
        }
        setFiles([...unique.values()].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5));
        setFilesState("ready");
      }

      setLoadedAt(clockTime(new Date()));

      // Opening the circle marks it read, as opening a direct chat does
      if (isMember && !memberRes.error) {
        await supabase.from("room_members").update({ last_read_at: new Date().toISOString() }).eq("room_id", groupId).eq("user_id", meId);
      }
    };

    void load();
    return () => {
      live = false;
    };
  }, [meId, active, groupId, reloadKey]);

  /* ─── Realtime: posts, edits, deletions and people joining or leaving ─── */
  useEffect(() => {
    if (!meId || !groupId || !active) return;

    const profileOf = async (id: string) => {
      const { data } = await supabase.from("profiles").select(PROFILE_FIELDS).eq("id", id).maybeSingle();
      return (data ?? null) as CirclePerson | null;
    };

    const channelName = `grp-${groupId}`;
    const stale = supabase.getChannels().find((item) => item.topic === `realtime:${channelName}`);
    if (stale) void supabase.removeChannel(stale);

    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `room_id=eq.${groupId}` }, async (payload) => {
        const row = payload.new as unknown as ChatMessage;
        const current = messagesRef.current;
        if (current.some((message) => message.id === row.id)) return;
        // Your own post arriving: it takes the place of its optimistic bubble
        const local = current.find((message) => message._status === "sending" && message.sender_id === row.sender_id && message.content === row.content);
        if (local) {
          setMessages((list) =>
            list.map((message) => (message.id === local.id ? { ...row, sender: local.sender, _key: local._key, _fresh: local._fresh } : message)),
          );
          return;
        }
        const sender = await profileOf(row.sender_id);
        setMessages((list) => (list.some((message) => message.id === row.id) ? list : [...list, { ...row, sender: (sender ?? undefined) as Sender, _fresh: true }]));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `room_id=eq.${groupId}` }, (payload) => {
        const row = payload.new as unknown as ChatMessage;
        setMessages((list) => list.map((message) => (message.id === row.id ? { ...message, ...row } : message)));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages", filter: `room_id=eq.${groupId}` }, (payload) => {
        const deletedId = (payload.old as { id?: string } | null)?.id;
        if (deletedId) setMessages((list) => list.filter((message) => message.id !== deletedId));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "room_members", filter: `room_id=eq.${groupId}` }, async (payload) => {
        const userId = (payload.new as { user_id?: string } | null)?.user_id;
        if (!userId) return;
        const person = await profileOf(userId);
        if (person) setMembers((list) => (list.some((member) => member.id === person.id) ? list : [...list, person]));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "room_members", filter: `room_id=eq.${groupId}` }, (payload) => {
        const userId = (payload.old as { user_id?: string } | null)?.user_id;
        if (userId) setMembers((list) => list.filter((member) => member.id !== userId));
      })
      .subscribe();

    // Presence: who is typing
    const presence = supabase.channel(`presence-${groupId}`);
    presenceRef.current = presence;
    presence
      .on("presence", { event: "sync" }, () => {
        const state = presence.presenceState<{ id?: string; name?: string; isTyping?: boolean }>();
        const typing = Object.values(state)
          .flat()
          .filter((entry) => entry.isTyping && entry.id !== meId)
          .map((entry) => entry.name || "Someone");
        setTypingUsers(Array.from(new Set(typing)));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") await presence.track({ id: meId, name: meName, isTyping: false });
      });

    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      presenceRef.current = null;
      void supabase.removeChannel(channel);
      void supabase.removeChannel(presence);
    };
  }, [meId, meName, active, groupId]);

  /* ─── Derived ─── */
  const orderedMembers = useMemo(() => {
    const rank = (person: CirclePerson) => (person.id === room?.created_by ? 0 : person.id === meId ? 2 : 1);
    return [...members].sort((a, b) => rank(a) - rank(b));
  }, [members, room?.created_by, meId]);

  const isMember = members.some((member) => member.id === meId) || (membersState === "error" && !members.length);
  const isCreator = Boolean(room && meId && room.created_by === meId);
  const pinned = useMemo(() => messages.filter((message) => message.is_pinned), [messages]);
  const activeChannel: Channel = channel === "pinned" && pinned.length ? "pinned" : "general";
  const visible = activeChannel === "pinned" ? pinned : messages;
  const channels: Array<{ value: Channel; label: string; count?: number }> = pinned.length
    ? [
        { value: "general", label: "General" },
        { value: "pinned", label: "Pinned", count: pinned.length },
      ]
    : [];
  const code = room ? courseCodeOf(room) : null;
  const filesScope = code ? courseShort(code) : room?.location || null;
  const subline = room
    ? [membersState !== "ready" && !members.length ? "" : membersLabel(members.length), room.location ?? "", room.is_public ? "" : "private"]
        .filter(Boolean)
        .join(", ")
    : "";

  /* "2 unread": posts by others that arrived since your last visit (not the ones that came in live) */
  const unread = useMemo(() => {
    const mark = readMark?.roomId === groupId && readMark.at ? Date.parse(readMark.at) : NaN;
    if (activeChannel !== "general" || Number.isNaN(mark)) return null;
    const fresh = messages.filter(
      (message) => !message._fresh && !message._status && message.sender_id !== meId && Date.parse(message.created_at) > mark,
    );
    return fresh.length ? { beforeId: fresh[0].id, count: fresh.length } : null;
  }, [messages, readMark, groupId, activeChannel, meId]);

  /* Open at the unread rule once; after that, follow the newest message only when the reader was at the bottom */
  const openedAtRule = useRef<string | null>(null);
  useLayoutEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const rule = node.querySelector<HTMLElement>("[data-unread-divider]");
    if (rule && openedAtRule.current !== groupId) {
      openedAtRule.current = groupId;
      node.scrollTop += rule.getBoundingClientRect().top - node.getBoundingClientRect().top - 56;
      atBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 96;
      return;
    }
    if (atBottom.current) node.scrollTop = node.scrollHeight;
  }, [visible, unread, typingUsers.length, messagesState, groupId]);

  const onScroll = () => {
    const node = scrollRef.current;
    if (node) atBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 96;
  };

  /* ─── Actions ─── */
  const retry = () => {
    if (roomState === "error") setRoomState("loading");
    if (membersState === "error") setMembersState("loading");
    if (messagesState === "error") setMessagesState("loading");
    if (filesState === "error") setFilesState("loading");
    setReloadKey((key) => key + 1);
  };

  const stopTyping = useCallback(() => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    if (meId) void presenceRef.current?.track({ id: meId, name: meName, isTyping: false });
  }, [meId, meName]);

  const onType = (text: string) => {
    setInputText(text);
    const presence = presenceRef.current;
    if (!presence || !meId) return;
    void presence.track({ id: meId, name: meName, isTyping: text.length > 0 });
    if (typingTimer.current) clearTimeout(typingTimer.current);
    if (text) typingTimer.current = setTimeout(stopTyping, 3000);
  };

  const send = async (content: string, retryOf?: ThreadMessage) => {
    if (!profile || !content) return;
    const key = retryOf?._key ?? retryOf?.id ?? `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    atBottom.current = true;
    setChannel("general");
    stopTyping();
    if (retryOf) {
      setMessages((list) => list.map((message) => (message.id === retryOf.id ? { ...message, _status: "sending" } : message)));
    } else {
      const sender: Sender = {
        id: profile.id,
        name: profile.name,
        roll_no: profile.roll_no,
        programme: profile.programme,
        batch_year: profile.batch_year,
        avatar_url: profile.avatar_url,
      };
      setMessages((list) => [
        ...list,
        { id: key, _key: key, _fresh: true, _status: "sending", room_id: groupId, sender_id: profile.id, content, is_anon: false, is_pinned: false, is_edited: false, created_at: new Date().toISOString(), sender },
      ]);
    }

    const { data, error } = await supabase.from("messages").insert({ room_id: groupId, sender_id: profile.id, content, is_anon: false }).select().single();
    const localId = retryOf?.id ?? key;
    if (error || !data) {
      setMessages((list) => list.map((message) => (message.id === localId ? { ...message, _status: "failed" } : message)));
      return;
    }
    const saved = data as ChatMessage;
    setMessages((list) => {
      const index = list.findIndex((message) => message.id === localId);
      if (index < 0) return list; // realtime already put the saved post in its place
      if (list.some((message) => message.id === saved.id)) return list.filter((_, position) => position !== index);
      const next = [...list];
      next[index] = { ...saved, sender: list[index].sender, _key: list[index]._key, _fresh: list[index]._fresh };
      return next;
    });
  };

  const submit = () => {
    const text = inputText.trim();
    if (!text) return;
    setInputText("");
    void send(text);
  };

  const removeMessage = async (message: ThreadMessage) => {
    // The message's own menu button goes with it: keep focus in the thread's composer
    composerRef.current?.focus({ preventScroll: true });
    if (message._status) {
      setMessages((list) => list.filter((item) => item.id !== message.id));
      return;
    }
    const previous = messagesRef.current;
    setMessages((list) => list.filter((item) => item.id !== message.id));
    const { error } = await supabase.from("messages").delete().eq("id", message.id).eq("sender_id", meId ?? "");
    if (error) {
      setMessages(previous);
      toast.error("Couldn't delete the message.", { description: error.message });
    }
  };

  const togglePin = async (message: ThreadMessage) => {
    const next = !message.is_pinned;
    setMessages((list) => list.map((item) => (item.id === message.id ? { ...item, is_pinned: next } : item)));
    const { error } = await supabase.from("messages").update({ is_pinned: next }).eq("id", message.id);
    if (error) {
      setMessages((list) => list.map((item) => (item.id === message.id ? { ...item, is_pinned: !next } : item)));
      toast.error(next ? "Couldn't pin the message." : "Couldn't unpin the message.", { description: error.message });
    }
  };

  const copyMessage = (message: ThreadMessage) => {
    navigator.clipboard.writeText(message.content).then(
      () => toast("Copied the message."),
      () => toast.error("Couldn't copy the message."),
    );
  };

  const me: CirclePerson | null = profile
    ? { id: profile.id, name: profile.name, avatar_url: profile.avatar_url, roll_no: profile.roll_no, programme: profile.programme, batch_year: profile.batch_year }
    : null;

  const undoJoin = async (circle: Room) => {
    if (!meId) return;
    const { error } = await supabase.from("room_members").delete().eq("room_id", circle.id).eq("user_id", meId);
    if (error) {
      toast.error(`Couldn't leave ${circle.name}.`, { description: error.message });
      return;
    }
    setMembers((list) => list.filter((member) => member.id !== meId));
    setMessages([]);
  };

  const joinHere = async () => {
    if (!room || !me) return;
    const circle = room;
    setJoining(true);
    const { error } = await supabase.from("room_members").insert({ room_id: circle.id, user_id: me.id });
    setJoining(false);
    if (error) {
      toast.error(`Couldn't join ${circle.name}.`, { description: error.message });
      return;
    }
    setMembers((list) => (list.some((member) => member.id === me.id) ? list : [...list, me]));
    setMessagesState("loading");
    setReloadKey((key) => key + 1);
    toast(`Joined ${circle.name}.`, { duration: 5000, action: { label: "Undo", onClick: () => void undoJoin(circle) } });
  };

  const leave = async () => {
    if (!room || !meId) return;
    const circle = room;
    setBusy(true);
    const { error } = await supabase.from("room_members").delete().eq("room_id", circle.id).eq("user_id", meId);
    setBusy(false);
    if (error) {
      toast.error(`Couldn't leave ${circle.name}.`, { description: error.message });
      return;
    }
    setConfirm(null);
    toast(`Left ${circle.name}.`, {
      duration: 5000,
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: rejoinError } = await supabase.from("room_members").insert({ room_id: circle.id, user_id: meId });
          if (rejoinError) toast.error(`Couldn't rejoin ${circle.name}.`, { description: rejoinError.message });
          else router.push(`/groups/${circle.id}`);
        },
      },
    });
    router.push("/groups");
  };

  const destroy = async () => {
    if (!room || !meId) return;
    const circle = room;
    setBusy(true);
    const { error } = await supabase.from("rooms").delete().eq("id", circle.id).eq("created_by", meId);
    setBusy(false);
    if (error) {
      toast.error(`Couldn't delete ${circle.name}.`, { description: error.message });
      return;
    }
    setConfirm(null);
    toast(`Deleted ${circle.name}.`);
    router.push("/groups");
  };

  const toggleSide = () => {
    setSideMoved(true);
    if (wide) setSideHidden((hidden) => !hidden);
    else setSheetOpen((open) => !open);
  };
  const sideOpen = wide ? !sideHidden : sheetOpen;

  const moreActions: MenuAction[] = [];
  if (room && isMember && membersState !== "error") moreActions.push({ label: "Leave circle", icon: LogOut, danger: true, onSelect: () => setConfirm("leave") });
  if (isCreator) moreActions.push({ label: "Delete circle", icon: Trash2, danger: true, onSelect: () => setConfirm("delete") });

  /* ─── Render ─── */
  if (profile && !active) {
    return <LockedScreen title="Study Circles locked" description="Only approved accounts can open circles. You'll get in as soon as an admin approves you." />;
  }

  if (roomState === "missing" || (roomState === "error" && !room)) {
    const missing = roomState === "missing";
    return (
      <div className="flex h-full flex-col">
        <header className="flex h-16 shrink-0 items-center gap-1 border-b border-[var(--border)] px-2 sm:px-3">
          <BackLink />
          <h1 className="truncate px-1 text-h2">{missing ? "Circle not found" : "Study circle"}</h1>
        </header>
        <div className="space-y-4 p-4 sm:p-6">
          {missing ? (
            <EmptyState
              title="This circle doesn't exist, or it was deleted."
              action={
                <ButtonLink href="/groups" variant="secondary" size="sm" className="-my-1.5">
                  Back to Study Circles
                </ButtonLink>
              }
            />
          ) : (
            <ErrorBlock what="this circle" lastUpdated={loadedAt ?? undefined} onRetry={retry} />
          )}
          <SampleNotice />
        </div>
      </div>
    );
  }

  const side = room ? (
    <CircleSide
      headingId={sideHeadingId}
      description={circleBlurb(room)}
      members={orderedMembers}
      membersState={membersState}
      creatorId={room.created_by}
      meId={meId ?? ""}
      files={files}
      filesState={filesState}
      filesScope={filesScope}
      lastUpdated={loadedAt}
      onRetry={retry}
      canLeave={isMember && membersState !== "error"}
      onLeave={() => {
        setSheetOpen(false);
        setConfirm("leave");
      }}
      onClose={wide ? undefined : () => setSheetOpen(false)}
    />
  ) : null;

  const threadLoading = !room || (messagesState === "loading" && !messages.length);

  return (
    <div className="relative flex h-full min-h-0 overflow-hidden">
      {/* ─── Thread ─── */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className={cn("flex h-16 shrink-0 items-center gap-1 px-2 sm:px-3", !channels.length && "border-b border-[var(--border)]")}>
          <BackLink />
          <div className="min-w-0 flex-1 px-1">
            {room ? (
              <>
                <h1 className="truncate text-h2">{room.name}</h1>
                <p className="truncate text-xs text-[var(--muted)] tabular">{subline || <span className="sr-only">Loading</span>}</p>
              </>
            ) : (
              <>
                <h1 className="text-h2">
                  <span className="sr-only">Loading circle</span>
                  <span aria-hidden="true" className={cn(bar, "my-0.5 h-4 w-40")} />
                </h1>
                <span aria-hidden="true" className={cn(bar, "mt-1 h-3 w-32")} />
              </>
            )}
          </div>
          <IconButton
            ref={membersButtonRef}
            onClick={toggleSide}
            disabled={!room}
            aria-label="Members and files"
            title="Members and files"
            aria-expanded={sideOpen}
            aria-controls={sideOpen ? "circle-side" : undefined}
            className="aria-expanded:bg-[var(--active)] aria-expanded:text-[var(--text)]"
          >
            <Users size={16} strokeWidth={1.5} aria-hidden="true" />
          </IconButton>
          <Menu label="More" icon={EllipsisVertical} actions={moreActions} />
        </header>

        {channels.length ? (
          <UnderlineTabs
            label="Channels"
            tabs={channels}
            value={activeChannel}
            onChange={(value) => {
              atBottom.current = true;
              setChannel(value);
            }}
            className="shrink-0 px-4 sm:px-6"
          />
        ) : null}

        <section
          ref={scrollRef}
          onScroll={onScroll}
          aria-label={room ? `Posts in ${room.name}` : "Posts"}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          <div className="mx-auto w-full max-w-[var(--content-narrow)] px-3 pb-4 sm:px-6">
            {roomState === "error" ? (
              <ErrorBlock what="this circle" lastUpdated={loadedAt ?? undefined} onRetry={retry} className="mt-4" />
            ) : messagesState === "error" ? (
              <ErrorBlock what="posts" lastUpdated={loadedAt ?? undefined} onRetry={retry} className="mt-4" />
            ) : null}

            {threadLoading ? (
              <ThreadSkeleton />
            ) : !isMember ? (
              <EmptyState title={`Join ${room.name} to read its posts.`} className="mt-10" />
            ) : messagesState === "ready" && !visible.length ? (
              <EmptyState title={`No posts in ${room.name} yet.`} className="mt-10" />
            ) : (
              <CircleThread
                messages={visible}
                meId={meId ?? ""}
                unread={unread}
                canPin={isCreator}
                onCopy={copyMessage}
                onTogglePin={(message) => void togglePin(message)}
                onDelete={(message) => void removeMessage(message)}
                onRetry={(message) => void send(message.content, message)}
              />
            )}

            <p aria-live="polite" className="mt-2 min-h-4 px-10 text-xs text-[var(--muted)]">
              {typingSentence(typingUsers)}
            </p>
          </div>
        </section>

        {room && isMember ? (
          <div className="mx-auto w-full max-w-[var(--content-narrow)] sm:px-2">
            <ChatComposer value={inputText} onChange={onType} onSubmit={submit} placeholder={`Message ${room.name}`} inputRef={composerRef} />
          </div>
        ) : room && membersState === "ready" ? (
          <div className="shrink-0 border-t border-[var(--border)] px-4 py-3 sm:px-6">
            <div className="mx-auto flex max-w-[var(--content-narrow)] flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="text-sm text-[var(--muted)]">
                {room.is_public ? `Join ${room.name} to read and post.` : `${room.name} is private. Only its members can read it.`}
              </p>
              {room.is_public ? (
                <Button variant="primary" onClick={() => void joinHere()} loading={joining}>
                  Join circle
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {/* ─── Members and files: a 320px column on wide screens, a sheet below ─── */}
      {side && wide && !sideHidden ? (
        <aside
          id="circle-side"
          aria-labelledby={sideHeadingId}
          className={cn("flex w-[var(--panel-width)] shrink-0 flex-col border-l border-[var(--border)] bg-[var(--surface)]", sideMoved && "animate-slide-in-right")}
        >
          {side}
        </aside>
      ) : null}
      {side && !wide && sheetOpen ? (
        <SideSheet onClose={() => setSheetOpen(false)} labelledBy={sideHeadingId} returnFocusTo={membersButtonRef}>
          <div id="circle-side" className="h-full">
            {side}
          </div>
        </SideSheet>
      ) : null}

      {room ? (
        <>
          <ConfirmDialog
            open={confirm === "leave"}
            onClose={() => setConfirm(null)}
            onConfirm={() => void leave()}
            title={`Leave ${room.name}?`}
            description={room.is_public ? "You can join again from Discover." : "It is private, so you can't join again from Discover."}
            confirmLabel="Leave circle"
            loading={busy}
          />
          <ConfirmDialog
            open={confirm === "delete"}
            onClose={() => setConfirm(null)}
            onConfirm={() => void destroy()}
            title={`Delete ${room.name}?`}
            description={`Every post in it will be deleted for all ${membersLabel(members.length)}. This can't be undone.`}
            confirmLabel="Delete circle"
            loading={busy}
          />
        </>
      ) : null}
    </div>
  );
}
