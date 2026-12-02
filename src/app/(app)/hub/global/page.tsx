"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { ChatComposer } from "@/components/chat/ChatParts";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { ErrorBlock } from "@/components/ui/Feedback";
import { Missing } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { createClientComponentClient } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { clockTime } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { GLOBAL_ROOM, useHub } from "../HubContext";
import {
  Bar,
  FloatingMenu,
  SidePanel,
  ThreadHeader,
  ThreadNotice,
  ThreadView,
  activeLabel,
  menuAnchor,
  type MenuAnchor,
  type MenuItem,
  type ThreadMessage,
  type UnreadDivider,
} from "../ThreadParts";

const supabase = createClientComponentClient();
const roomId = GLOBAL_ROOM;
const SENDER_FIELDS = "id, name, roll_no, programme, batch_year, avatar_url";

type Member = Pick<Profile, "id" | "name" | "roll_no" | "programme" | "batch_year" | "avatar_url" | "last_active">;

export default function GlobalHubPage() {
  const { profile } = useAuth();
  const { markRead } = useHub();

  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [loadKey, setLoadKey] = useState(0);
  const [divider, setDivider] = useState<UnreadDivider | null>(null);
  const [live, setLive] = useState(true);

  const [inputText, setInputText] = useState("");
  const [menu, setMenu] = useState<{ anchor: MenuAnchor; items: MenuItem[]; key: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ThreadMessage | null>(null);

  const [members, setMembers] = useState<Member[] | null>(null);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [membersKey, setMembersKey] = useState(0);
  const [showMembers, setShowMembers] = useState(false);

  const membersButtonRef = useRef<HTMLButtonElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const loadedRef = useRef(false);

  const myId = profile?.id ?? "";
  const active = profile?.status === "active";

  /* The channel: join on first visit, load with senders, follow new and deleted messages */
  useEffect(() => {
    if (!myId || !active) return;
    let mounted = true;

    const hydrateWithSenders = async (rows: ThreadMessage[]) => {
      const senderIds = Array.from(new Set(rows.map((row) => row.sender_id)));
      const { data: senders } = senderIds.length ? await supabase.from("profiles").select(SENDER_FIELDS).in("id", senderIds) : { data: [] };
      const senderMap = new Map(((Array.isArray(senders) ? senders : []) as Member[]).map((sender) => [sender.id, sender]));
      return rows.map((row) => ({ ...row, sender: senderMap.get(row.sender_id) }));
    };

    const load = async () => {
      await supabase.from("room_members").insert({ room_id: roomId, user_id: myId });

      // Read before marking read, so the thread can show where the unread messages start
      const { data: membership } = await supabase.from("room_members").select("last_read_at").eq("room_id", roomId).eq("user_id", myId).maybeSingle();
      const lastReadAt = (membership as { last_read_at?: string | null } | null)?.last_read_at ?? null;

      const { data, error } = await supabase
        .from("messages")
        .select("id, room_id, sender_id, content, is_anon, is_edited, created_at")
        .eq("room_id", roomId)
        .order("created_at", { ascending: true })
        .limit(120);

      if (!mounted) return;
      if (error) {
        setLoadError(error.message);
        setReady(true);
        return;
      }

      const enriched = await hydrateWithSenders((Array.isArray(data) ? data : []) as ThreadMessage[]);
      if (!mounted) return;
      setMessages((current) => [...enriched, ...current.filter((message) => message.status)]);
      // A first visit starts with nothing marked unread
      const since = lastReadAt ? new Date(lastReadAt).getTime() : Number.POSITIVE_INFINITY;
      const unread = enriched.filter((message) => message.sender_id !== myId && new Date(message.created_at).getTime() > since);
      setDivider(unread.length ? { beforeId: unread[0].id, count: unread.length } : null);
      setLoadError(null);
      setLoadedAt(new Date().toISOString());
      setReady(true);
      loadedRef.current = true;
      markRead(roomId);
    };

    void load();

    // Clean up any stale channel (React Strict Mode / HMR)
    const channelName = `msg-${roomId}`;
    const stale = supabase.getChannels().find((channel) => channel.topic === `realtime:${channelName}`);
    if (stale) supabase.removeChannel(stale);

    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` }, async (payload) => {
        const row = payload.new as ThreadMessage;
        const { data: sender } = await supabase.from("profiles").select(SENDER_FIELDS).eq("id", row.sender_id).maybeSingle();
        setMessages((current) => {
          if (current.some((item) => item.id === row.id)) return current;
          return [...current, { ...row, sender: (sender as Member | null) ?? undefined, fresh: true }];
        });
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` }, (payload) => {
        const deletedId = (payload.old as { id?: string } | null)?.id;
        if (deletedId) setMessages((current) => current.filter((item) => item.id !== deletedId));
      })
      .subscribe((state) => {
        if (state === "SUBSCRIBED") setLive(true);
        else if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") setLive(false);
      });

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, [myId, active, loadKey, markRead]);

  /* Leaving the channel counts what arrived while it was open as read */
  useEffect(() => {
    if (!myId || !active) return;
    return () => {
      if (loadedRef.current) markRead(roomId);
    };
  }, [myId, active, markRead]);

  /* Members, for the header count and the Members column */
  useEffect(() => {
    if (!myId || !active) return;
    let mounted = true;
    const load = async () => {
      const { data, error } = await supabase
        .from("room_members")
        .select("user_id, profiles(id, name, roll_no, programme, batch_year, avatar_url, last_active)")
        .eq("room_id", roomId);
      if (!mounted) return;
      if (error) {
        setMembersError(error.message);
        return;
      }
      const rows = (Array.isArray(data) ? data : []) as Array<{ profiles: unknown }>;
      setMembersError(null);
      setMembers(rows.map((row) => row.profiles as Member | null).filter((member): member is Member => Boolean(member)));
    };
    void load();
    return () => {
      mounted = false;
    };
  }, [myId, active, membersKey]);

  const sender = useMemo<ThreadMessage["sender"]>(
    () =>
      profile
        ? { id: profile.id, name: profile.name, roll_no: profile.roll_no, programme: profile.programme, batch_year: profile.batch_year, avatar_url: profile.avatar_url }
        : undefined,
    [profile],
  );

  /* Sending: the bubble shows at once; a failure keeps it with "Not sent. Retry" */
  const sendText = useCallback(
    async (text: string, retryOf?: ThreadMessage) => {
      if (!myId) return;
      const clientKey = retryOf?.clientKey ?? `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const optimistic: ThreadMessage = {
        id: clientKey,
        clientKey,
        room_id: roomId,
        sender_id: myId,
        content: text,
        is_anon: false,
        created_at: new Date().toISOString(),
        status: "sending",
        fresh: true,
        sender,
      };
      setMessages((current) => [...current.filter((message) => message.clientKey !== clientKey), optimistic]);

      const { data, error } = await supabase.from("messages").insert({ room_id: roomId, sender_id: myId, content: text, is_anon: false }).select().single();
      if (error || !data) {
        setMessages((current) => current.map((message) => (message.clientKey === clientKey && message.status ? { ...message, status: "failed" } : message)));
        return;
      }
      const stored = { ...(data as ThreadMessage), sender };
      setMessages((current) =>
        current.some((message) => message.id === stored.id)
          ? current.filter((message) => !(message.clientKey === clientKey && message.status))
          : current.map((message) => (message.clientKey === clientKey && message.status ? { ...stored, clientKey, fresh: true } : message)),
      );
    },
    [myId, sender],
  );

  const handleSubmit = async () => {
    const text = inputText.trim();
    if (!text) return;
    setInputText("");
    await sendText(text);
  };

  const removeMessage = async (message: ThreadMessage) => {
    setPendingDelete(null);
    if (message.status) {
      setMessages((current) => current.filter((item) => item.clientKey !== message.clientKey));
      return;
    }
    const previous = messages;
    setMessages((current) => current.filter((item) => item.id !== message.id));
    const { error } = await supabase.from("messages").delete().eq("id", message.id).eq("sender_id", myId);
    if (error) {
      setMessages(previous);
      toast.error("Couldn't delete the message.");
    }
  };

  const openMenu = (message: ThreadMessage, event: React.MouseEvent<HTMLElement>) => {
    event.preventDefault();
    const items: MenuItem[] = [
      {
        label: "Copy",
        icon: Copy,
        onSelect: () => {
          void navigator.clipboard.writeText(message.content).then(() => toast("Copied message."));
        },
      },
    ];
    if (message.sender_id === myId) {
      items.push({
        label: message.status ? "Discard" : "Delete message",
        icon: Trash2,
        danger: true,
        onSelect: () => (message.status ? void removeMessage(message) : setPendingDelete(message)),
      });
    }
    setMenu({ anchor: menuAnchor(event, items.length), items, key: message.clientKey ?? message.id });
  };

  const closeMembers = () => {
    setShowMembers(false);
    membersButtonRef.current?.focus();
  };

  if (!profile) {
    return <ThreadNotice title="Global Hub" body="Opening the channel." />;
  }
  if (!active) {
    return (
      <ThreadNotice
        title="Chats are locked."
        body="Only approved accounts can join the conversation. You'll get in as soon as an admin approves you."
        action={
          <ButtonLink href="/dashboard" variant="secondary">
            Go to dashboard
          </ButtonLink>
        }
      />
    );
  }

  // Others by last active, newest first; you last
  const sortedMembers = (members ?? [])
    .filter((member) => member.id !== myId)
    .sort((a, b) => new Date(b.last_active ?? 0).getTime() - new Date(a.last_active ?? 0).getTime());
  const me = (members ?? []).find((member) => member.id === myId);

  const subline = [
    members ? `${members.length} ${members.length === 1 ? "member" : "members"}` : membersError ? "Department-wide channel" : null,
    live ? null : "live updates paused",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="relative flex h-full min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <ThreadHeader
          title="Global Hub"
          subline={subline || <Bar className="mt-1 h-3 w-20 rounded-[var(--radius-bar)]" />}
          avatar={<Avatar name="Global Hub" size={40} />}
          action={
            <IconButton
              ref={membersButtonRef}
              onClick={() => setShowMembers((open) => !open)}
              aria-label="Members"
              aria-expanded={showMembers}
              aria-controls={showMembers ? "hub-members" : undefined}
              className={showMembers ? "bg-[var(--active)]" : undefined}
            >
              <Users size={16} strokeWidth={1.5} />
            </IconButton>
          }
        />

        <ThreadView
          messages={messages}
          myId={myId}
          ready={ready}
          showSenders
          divider={divider}
          error={loadError}
          lastUpdated={loadedAt ? clockTime(loadedAt) : null}
          onRetryLoad={() => setLoadKey((key) => key + 1)}
          menuFor={menu?.key}
          onOpenMenu={openMenu}
          onRetrySend={(message) => void sendText(message.content, message)}
          empty={
            <>
              <p className="text-sm text-[var(--text)]">No messages in Global Hub yet.</p>
              <Button variant="secondary" size="sm" onClick={() => composerRef.current?.focus()}>
                Write a message
              </Button>
            </>
          }
        />

        <ChatComposer value={inputText} onChange={setInputText} onSubmit={handleSubmit} disabled={!ready} inputRef={composerRef} placeholder="Message Global Hub" />
      </div>

      {showMembers ? (
        <SidePanel id="hub-members" title="Members" count={members ? members.length : undefined} onClose={closeMembers}>
          {membersError ? (
            <ErrorBlock
              what="members"
              onRetry={() => {
                setMembersError(null);
                setMembers(null);
                setMembersKey((key) => key + 1);
              }}
            />
          ) : members === null ? (
            <div role="status" aria-label="Loading members" className="flex flex-col">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="flex h-12 items-center gap-3 px-2">
                  <Bar className="h-8 w-8 rounded-full" />
                  <span className="flex flex-col gap-1.5">
                    <Bar className="h-3.5 w-32 rounded-[var(--radius-bar)]" />
                    <Bar className="h-3 w-20 rounded-[var(--radius-bar)]" />
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <ul className="-mx-2">
              {sortedMembers.map((member) => (
                <MemberRow key={member.id} member={member} />
              ))}
              {me ? <MemberRow member={me} you /> : null}
            </ul>
          )}
        </SidePanel>
      ) : null}

      {menu ? <FloatingMenu anchor={menu.anchor} items={menu.items} label="Message actions" onClose={() => setMenu(null)} /> : null}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && void removeMessage(pendingDelete)}
        title="Delete this message?"
        description="It will be removed from Global Hub for everyone."
        confirmLabel="Delete message"
      />
    </div>
  );
}

/** 48px: a 32px disc, the name in ink, when they were last active; Message on hover and focus. */
function MemberRow({ member, you }: { member: Member; you?: boolean }) {
  return (
    <li className="group flex h-12 items-center gap-1 rounded-[var(--radius-inner)] pr-1 transition-colors duration-[var(--t-ui)] hover:bg-[var(--hover)]">
      <Link
        href={`/profile/${member.id}`}
        className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-[var(--radius-inner)] px-2"
        aria-label={you ? `${member.name} (you), profile` : `${member.name}, profile`}
      >
        <Avatar name={member.name} src={member.avatar_url} size={32} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-[var(--text)]">
            {member.name}
            {you ? <span className="text-[var(--muted)]"> (you)</span> : null}
          </span>
          {you ? null : (
            <span className="block truncate text-xs text-[var(--muted)]">
              {member.last_active ? activeLabel(member.last_active) : <Missing label="Last active unknown" />}
            </span>
          )}
        </span>
      </Link>
      {!you ? (
        <ButtonLink
          href={`/hub/${member.id}`}
          variant="secondary"
          size="sm"
          aria-label={`Message ${member.name}`}
          className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
        >
          Message
        </ButtonLink>
      ) : null}
    </li>
  );
}
