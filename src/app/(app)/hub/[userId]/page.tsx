"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Copy, Info, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ChatComposer } from "@/components/chat/ChatParts";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { ErrorBlock } from "@/components/ui/Feedback";
import { Missing } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { courseShort } from "@/lib/labels";
import { createClientComponentClient } from "@/lib/supabase";
import type { Profile, ResourceItem, Room, ScheduleEntry } from "@/lib/types";
import { clockTime, formatBadge, timeAgo, timeShort } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { GLOBAL_ROOM, deleteChatDescription, useHub } from "../HubContext";
import {
  Bar,
  FloatingMenu,
  SideLink,
  SidePanel,
  SideSection,
  ThreadHeader,
  ThreadHeaderSkeleton,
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

export default function DirectMessagePage() {
  const { userId } = useParams<{ userId: string }>();
  // A fresh thread per person: scroll position, divider and drafts never leak between chats
  return <DirectThread key={userId} otherUserId={userId} />;
}

interface Attachment {
  id: string;
  url: string;
  title: string;
  created_at: string;
}

/** Photos and links shared in the conversation, newest first. */
function attachmentsOf(messages: ThreadMessage[]): Attachment[] {
  const found: Attachment[] = [];
  for (const message of messages) {
    if (message.status) continue;
    const photo = message.content.match(/!\[[^\]]*\]\(([^)\s]+)\)/)?.[1];
    if (photo) {
      found.push({ id: message.id, url: photo, title: "Photo", created_at: message.created_at });
      continue;
    }
    const link = message.content.match(/https?:\/\/[^\s)]+/)?.[0];
    if (link) {
      let title = link;
      try {
        const parsed = new URL(link);
        const last = decodeURIComponent(parsed.pathname.split("/").filter(Boolean).pop() ?? "");
        title = last ? `${parsed.hostname}, ${last}` : parsed.hostname;
      } catch {
        // Keep the raw link as its title
      }
      found.push({ id: message.id, url: link, title, created_at: message.created_at });
    }
  }
  return found.reverse().slice(0, 5);
}

function DirectThread({ otherUserId }: { otherUserId: string }) {
  const { profile } = useAuth();
  const router = useRouter();
  const { chats, markRead, setFavorite, deleteChat, countMessages } = useHub();

  const [otherUser, setOtherUser] = useState<Profile | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "failed">("loading");
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [loadKey, setLoadKey] = useState(0);
  const [divider, setDivider] = useState<UnreadDivider | null>(null);
  const [live, setLive] = useState(true);

  const [inputText, setInputText] = useState("");
  const [composerError, setComposerError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ anchor: MenuAnchor; items: MenuItem[]; key: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ThreadMessage | null>(null);

  const [showInfo, setShowInfo] = useState(false);
  const [chatCount, setChatCount] = useState<number | null>(null);
  const [deletingChat, setDeletingChat] = useState(false);
  const [mutualRooms, setMutualRooms] = useState<Room[]>([]);
  const [sharedClasses, setSharedClasses] = useState<ScheduleEntry[]>([]);
  const [theirFiles, setTheirFiles] = useState<ResourceItem[]>([]);
  const [contextState, setContextState] = useState<"loading" | "ready" | "error">("loading");
  const [contextKey, setContextKey] = useState(0);

  const infoButtonRef = useRef<HTMLButtonElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const loadedRef = useRef(false);

  const myId = profile?.id ?? "";
  const isSelf = Boolean(myId) && myId === otherUserId;
  const roomId = myId && otherUserId && !isSelf ? [myId, otherUserId].sort().join("-") : "";

  /* The conversation: create the room on first contact, load messages, follow changes */
  useEffect(() => {
    if (!roomId) return;
    let mounted = true;

    const load = async () => {
      const { data: userProfile, error: profileError } = await supabase.from("profiles").select("*").eq("id", otherUserId).maybeSingle();
      if (!mounted) return;
      if (profileError) {
        setLoadError(profileError.message);
        setStatus("failed");
        return;
      }
      if (!userProfile) {
        setStatus("missing");
        return;
      }
      setOtherUser(userProfile as Profile);

      // Create the room and both memberships on first contact (no-ops otherwise)
      await supabase.from("rooms").insert({ id: roomId, name: `DM_${roomId}`, is_public: false, created_by: myId });
      await supabase.from("room_members").insert({ room_id: roomId, user_id: myId });
      await supabase.from("room_members").insert({ room_id: roomId, user_id: otherUserId });

      // Read before marking read, so the thread can show where the unread messages start
      const { data: membership } = await supabase.from("room_members").select("last_read_at").eq("room_id", roomId).eq("user_id", myId).maybeSingle();
      const lastReadAt = (membership as { last_read_at?: string | null } | null)?.last_read_at ?? null;

      const { data: rows, error: messagesError } = await supabase
        .from("messages")
        .select("*")
        .eq("room_id", roomId)
        .order("created_at", { ascending: true })
        .limit(120);

      if (!mounted) return;
      if (messagesError) {
        setLoadError(messagesError.message);
        setStatus("ready");
        return;
      }

      const list = (Array.isArray(rows) ? rows : []) as ThreadMessage[];
      // Sends still in flight survive a reload
      setMessages((current) => [...list, ...current.filter((message) => message.status)]);
      const since = lastReadAt ? new Date(lastReadAt).getTime() : 0;
      const unread = list.filter((message) => message.sender_id !== myId && new Date(message.created_at).getTime() > since);
      setDivider(unread.length ? { beforeId: unread[0].id, count: unread.length } : null);
      setLoadError(null);
      setLoadedAt(new Date().toISOString());
      setStatus("ready");
      loadedRef.current = true;

      // Opening the conversation marks it read
      markRead(roomId);
    };

    void load();

    // Clean up any stale channel (React Strict Mode / HMR)
    const channelName = `dm-${roomId}`;
    const stale = supabase.getChannels().find((channel) => channel.topic === `realtime:${channelName}`);
    if (stale) supabase.removeChannel(stale);

    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` }, (payload) => {
        const row = payload.new as ThreadMessage;
        setMessages((current) => (current.some((item) => item.id === row.id) ? current : [...current, { ...row, fresh: true }]));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` }, (payload) => {
        const row = payload.new as ThreadMessage;
        setMessages((current) => current.map((item) => (item.id === row.id ? { ...item, ...row } : item)));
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
  }, [roomId, otherUserId, myId, loadKey, markRead]);

  /* Leaving the conversation counts what arrived while it was open as read */
  useEffect(() => {
    if (!roomId) return;
    return () => {
      if (loadedRef.current) markRead(roomId);
    };
  }, [roomId, markRead]);

  /* What the two of you share: circles, classes, and their files */
  useEffect(() => {
    if (!roomId) return;
    let mounted = true;

    const load = async () => {
      const [mineResult, theirsResult, mySchedule, theirSchedule, files] = await Promise.all([
        supabase.from("room_members").select("room_id").eq("user_id", myId),
        supabase.from("room_members").select("room_id").eq("user_id", otherUserId),
        supabase.from("schedule").select("*").eq("user_id", myId),
        supabase.from("schedule").select("*").eq("user_id", otherUserId),
        supabase.from("resources").select("*").eq("uploaded_by", otherUserId).order("created_at", { ascending: false }).limit(8),
      ]);
      if (!mounted) return;
      if (mineResult.error || theirsResult.error) {
        setContextState("error");
        return;
      }

      const theirRoomIds = new Set(((theirsResult.data ?? []) as Array<{ room_id: string }>).map((row) => row.room_id));
      const mutualIds = ((mineResult.data ?? []) as Array<{ room_id: string }>).map((row) => row.room_id).filter((id) => id !== roomId && theirRoomIds.has(id));
      let rooms: Room[] = [];
      if (mutualIds.length > 0) {
        const { data } = await supabase.from("rooms").select("*").in("id", mutualIds).eq("is_public", true);
        rooms = ((data ?? []) as Room[]).sort((a, b) => Number(a.id === GLOBAL_ROOM) - Number(b.id === GLOBAL_ROOM) || a.name.localeCompare(b.name));
      }
      if (!mounted) return;
      setMutualRooms(rooms);

      const mine = (mySchedule.data ?? []) as ScheduleEntry[];
      const theirs = (theirSchedule.data ?? []) as ScheduleEntry[];
      const seen = new Set<string>();
      setSharedClasses(
        mine.filter((entry) => {
          const key = `${entry.subject}|${entry.type}`;
          if (seen.has(key)) return false;
          const shared = theirs.some((other) => other.subject === entry.subject && other.type === entry.type);
          if (shared) seen.add(key);
          return shared;
        }),
      );

      setTheirFiles(((files.data ?? []) as ResourceItem[]).filter((file) => file.status !== "deleted").slice(0, 5));
      setContextState("ready");
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [roomId, myId, otherUserId, contextKey]);

  /* Sending: the bubble shows at once; a failure keeps it with "Not sent. Retry" */
  const sendText = useCallback(
    async (text: string, retryOf?: ThreadMessage) => {
      if (!roomId) return;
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
      };
      setMessages((current) => [...current.filter((message) => message.clientKey !== clientKey), optimistic]);

      const { data, error } = await supabase.from("messages").insert({ room_id: roomId, sender_id: myId, content: text, is_anon: false }).select().single();
      if (error || !data) {
        setMessages((current) => current.map((message) => (message.clientKey === clientKey && message.status ? { ...message, status: "failed" } : message)));
        return;
      }
      const stored = data as ThreadMessage;
      setMessages((current) =>
        current.some((message) => message.id === stored.id)
          ? current.filter((message) => !(message.clientKey === clientKey && message.status))
          : current.map((message) => (message.clientKey === clientKey && message.status ? { ...stored, clientKey, fresh: true } : message)),
      );
    },
    [roomId, myId],
  );

  const handleSubmit = async () => {
    const text = inputText.trim();
    if (!text || !roomId) return;
    setComposerError(null);

    if (editingId) {
      const { error } = await supabase.from("messages").update({ content: text, is_edited: true }).eq("id", editingId).eq("sender_id", myId);
      if (error) {
        setComposerError("Couldn't save the edit. Your text is kept.");
        return;
      }
      setMessages((current) => current.map((message) => (message.id === editingId ? { ...message, content: text, is_edited: true } : message)));
      setEditingId(null);
      setInputText("");
      return;
    }

    setInputText("");
    await sendText(text);
  };

  const handleAttach = async (file: File) => {
    if (!roomId) return;
    if (!file.type.startsWith("image/")) {
      setComposerError("Only photos can be sent here. Share PDFs and other files through the Vault.");
      return;
    }
    setUploading(true);
    setComposerError(null);
    const extension = file.name.split(".").pop();
    const path = `${roomId}/${Math.random().toString(36).substring(2, 15)}.${extension}`;
    const { error: uploadError } = await supabase.storage.from("chat-attachments").upload(path, file);
    if (uploadError) {
      setComposerError(`Couldn't send the photo. ${uploadError.message}`);
      setUploading(false);
      return;
    }
    const {
      data: { publicUrl },
    } = supabase.storage.from("chat-attachments").getPublicUrl(path);
    setUploading(false);
    await sendText(`![image](${publicUrl})`);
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
    const mine = message.sender_id === myId;
    const items: MenuItem[] = [
      {
        label: "Copy",
        icon: Copy,
        onSelect: () => {
          void navigator.clipboard.writeText(message.content).then(() => toast("Copied message."));
        },
      },
    ];
    if (mine && !message.status) {
      items.push({
        label: "Edit",
        icon: Pencil,
        onSelect: () => {
          setEditingId(message.id);
          setInputText(message.content);
        },
      });
    }
    if (mine) {
      items.push({
        label: message.status ? "Discard" : "Delete message",
        icon: Trash2,
        danger: true,
        onSelect: () => (message.status ? void removeMessage(message) : setPendingDelete(message)),
      });
    }
    setMenu({ anchor: menuAnchor(event, items.length), items, key: message.clientKey ?? message.id });
  };

  const closeInfo = () => {
    setShowInfo(false);
    infoButtonRef.current?.focus();
  };

  const askDeleteChat = async () => {
    setChatCount(await countMessages(roomId));
  };

  const confirmDeleteChat = async () => {
    if (!otherUser) return;
    setDeletingChat(true);
    const failure = await deleteChat(roomId);
    setDeletingChat(false);
    if (failure) {
      toast.error(`Couldn't delete the chat with ${otherUser.name}.`);
      return;
    }
    setChatCount(null);
    toast(`Deleted chat with ${otherUser.name}.`);
    router.push("/hub");
  };

  /* Views that cannot show a thread */

  if (isSelf) {
    return (
      <ThreadNotice
        title="This is you."
        body="Pick a classmate from People to start a chat."
        action={
          <ButtonLink href={`/profile/${myId}`} variant="secondary">
            View your profile
          </ButtonLink>
        }
      />
    );
  }
  if (status === "missing") {
    return (
      <ThreadNotice
        title="Person not found."
        body="This classmate doesn't exist, or their profile isn't visible to you."
        action={
          <ButtonLink href="/hub" variant="secondary">
            Back to chats
          </ButtonLink>
        }
      />
    );
  }
  if (status === "failed") {
    return (
      <ThreadNotice
        title="Couldn't load this chat."
        body={loadError ?? undefined}
        action={
          <Button
            variant="secondary"
            onClick={() => {
              setStatus("loading");
              setLoadKey((key) => key + 1);
            }}
          >
            Retry
          </Button>
        }
      />
    );
  }

  const ready = status === "ready" && Boolean(otherUser) && Boolean(profile);
  const entry = chats.find((chat) => chat.roomId === roomId);
  const isFavorite = entry?.isFavorite ?? false;
  const firstName = otherUser?.name.split(" ")[0] ?? "";
  const subline = otherUser
    ? [otherUser.roll_no, formatBadge(otherUser.programme, otherUser.batch_year), activeLabel(otherUser.last_active), live ? null : "live updates paused"]
        .filter(Boolean)
        .join(", ")
    : "";

  const roomForIcebreaker = mutualRooms.find((room) => room.id !== GLOBAL_ROOM);
  const icebreakers = [
    `Hi ${firstName}`,
    sharedClasses.length > 0 ? `Ready for ${courseShort(sharedClasses[0].subject)}?` : "How are your classes going?",
    roomForIcebreaker ? `Saw you in ${roomForIcebreaker.name} too` : "Want to study together sometime?",
  ];
  const attachments = attachmentsOf(messages);

  const details: Array<[string, React.ReactNode]> = otherUser
    ? [
        ["Roll number", otherUser.roll_no || null],
        ["Programme", otherUser.programme || null],
        ["Batch", otherUser.batch_year ?? null],
        ["Reputation", otherUser.reputation_score ?? null],
        ["Last active", otherUser.last_active ? timeAgo(otherUser.last_active) : null],
      ]
    : [];

  return (
    <div className="relative flex h-full min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        {otherUser ? (
          <ThreadHeader
            title={otherUser.name}
            subline={subline}
            avatar={<Avatar name={otherUser.name} src={otherUser.avatar_url} size={40} />}
            action={
              <IconButton
                ref={infoButtonRef}
                onClick={() => setShowInfo((open) => !open)}
                aria-label="Contact info"
                aria-expanded={showInfo}
                aria-controls={showInfo ? "contact-info" : undefined}
                className={showInfo ? "bg-[var(--active)]" : undefined}
              >
                <Info size={16} strokeWidth={1.5} />
              </IconButton>
            }
          />
        ) : (
          <ThreadHeaderSkeleton title={chats.find((chat) => chat.otherUser?.id === otherUserId)?.name} />
        )}

        <ThreadView
          messages={messages}
          myId={myId}
          ready={ready}
          divider={divider}
          error={loadError}
          lastUpdated={loadedAt ? clockTime(loadedAt) : null}
          onRetryLoad={() => setLoadKey((key) => key + 1)}
          menuFor={menu?.key}
          onOpenMenu={openMenu}
          onRetrySend={(message) => void sendText(message.content, message)}
          empty={
            <>
              <p className="text-sm text-[var(--text)]">No messages with {firstName} yet.</p>
              <div role="group" aria-label="Suggested openers" className="flex flex-wrap justify-center">
                {icebreakers.map((text) => (
                  <button
                    key={text}
                    type="button"
                    className="chip"
                    onClick={() => {
                      setInputText(text);
                      composerRef.current?.focus();
                    }}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </>
          }
        />

        <ChatComposer
          value={inputText}
          onChange={setInputText}
          onSubmit={handleSubmit}
          sending={uploading}
          disabled={!ready}
          inputRef={composerRef}
          error={composerError}
          placeholder={editingId ? "Edit your message" : firstName ? `Message ${firstName}` : "Message"}
          editing={Boolean(editingId)}
          onCancelEdit={() => {
            setEditingId(null);
            setInputText("");
          }}
          onAttach={handleAttach}
        />
      </div>

      {showInfo && otherUser ? (
        <SidePanel id="contact-info" title="Contact info" onClose={closeInfo}>
          <div className="flex flex-col items-center pt-2 text-center">
            <Avatar name={otherUser.name} src={otherUser.avatar_url} size={96} />
            <p className="text-h3 mt-3">{otherUser.name}</p>
            <div className="mt-2 flex flex-wrap justify-center gap-x-1">
              <ButtonLink href={`/profile/${otherUser.id}`} variant="secondary" size="sm">
                View profile
              </ButtonLink>
              <Button variant="secondary" size="sm" onClick={() => void setFavorite(roomId, !isFavorite)}>
                {isFavorite ? "Remove from favourites" : "Add to favourites"}
              </Button>
            </div>
          </div>

          <dl className="mt-5">
            {details.map(([label, value]) => (
              <div key={label} className="flex h-7.5 items-center justify-between gap-4 text-sm">
                <dt className="shrink-0 text-[var(--muted)]">{label}</dt>
                <dd className="min-w-0 truncate text-right text-[var(--text)] tabular">{value != null && value !== "" ? value : <Missing />}</dd>
              </div>
            ))}
          </dl>

          {contextState === "error" ? (
            <ErrorBlock
              what="shared circles and files"
              onRetry={() => {
                setContextState("loading");
                setContextKey((key) => key + 1);
              }}
              className="mt-6"
            />
          ) : contextState === "loading" ? (
            <div role="status" aria-label="Loading shared circles and files" className="mt-6 flex flex-col gap-2">
              <Bar className="h-5 w-32 rounded-[var(--radius-bar)]" />
              <Bar className="h-10 w-full rounded-[var(--radius-inner)]" />
              <Bar className="h-10 w-full rounded-[var(--radius-inner)]" />
            </div>
          ) : (
            <>
              <SideSection title="Shared circles" count={mutualRooms.length} empty="No circles in common.">
                {mutualRooms.map((room) => (
                  <SideLink key={room.id} href={room.id === GLOBAL_ROOM ? "/hub/global" : `/groups/${room.id}`} title={room.name} />
                ))}
              </SideSection>
              <SideSection title="Classes in common" count={sharedClasses.length} empty="No classes in common.">
                {sharedClasses.map((entry) => (
                  <SideLink key={entry.id} href="/schedule" title={courseShort(entry.subject)} meta={entry.type} />
                ))}
              </SideSection>
              <SideSection title={`Files from ${firstName}`} count={theirFiles.length} empty={`${firstName} hasn't uploaded files yet.`}>
                {theirFiles.map((file) => (
                  <SideLink key={file.id} href={`/vault?file=${file.id}`} title={file.title} meta={timeShort(file.created_at)} />
                ))}
              </SideSection>
            </>
          )}

          <SideSection title="Photos and links" count={attachments.length} empty="Nothing shared in this chat yet.">
            {attachments.map((item) => (
              <SideLink key={item.id} href={item.url} external title={item.title} meta={timeShort(item.created_at)} />
            ))}
          </SideSection>

          <div className="mt-6 border-t border-[var(--border)] pt-3">
            <Button variant="danger-ghost" onClick={() => void askDeleteChat()}>
              Delete chat
            </Button>
          </div>
        </SidePanel>
      ) : null}

      {menu ? <FloatingMenu anchor={menu.anchor} items={menu.items} label="Message actions" onClose={() => setMenu(null)} /> : null}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && void removeMessage(pendingDelete)}
        title="Delete this message?"
        description="It will be removed for both of you."
        confirmLabel="Delete message"
      />

      <ConfirmDialog
        open={chatCount !== null}
        onClose={() => (deletingChat ? undefined : setChatCount(null))}
        onConfirm={() => void confirmDeleteChat()}
        title={otherUser ? `Delete chat with ${otherUser.name}?` : "Delete chat?"}
        description={deleteChatDescription(chatCount ?? 0)}
        confirmLabel="Delete chat"
        loading={deletingChat}
      />
    </div>
  );
}
