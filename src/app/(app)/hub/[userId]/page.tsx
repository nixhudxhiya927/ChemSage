"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, CheckCheck, Copy, FileText, Image as ImageIcon, Link as LinkIcon, MoreHorizontal, Pencil, Trash2, Users2 } from "lucide-react";
import { useParams } from "next/navigation";
import { ChatComposer, DaySeparator, clockTime, dayLabel } from "@/components/chat/ChatParts";
import { Avatar } from "@/components/ui/Avatar";
import { InlineAlert, LoadingCard, LockedScreen } from "@/components/ui/Feedback";
import { MessageDisplay } from "@/components/ui/MessageDisplay";
import { createClientComponentClient } from "@/lib/supabase";
import type { ChatMessage, Profile, Room, ScheduleEntry } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";

const supabase = createClientComponentClient();

export default function DirectMessagePage() {
  const { userId: otherUserId } = useParams<{ userId: string }>();
  const { profile } = useAuth();
  const [otherUser, setOtherUser] = useState<Profile | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [syncing, setSyncing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; message: ChatMessage } | null>(null);
  const [mutualRooms, setMutualRooms] = useState<Room[]>([]);
  const [sharedClasses, setSharedClasses] = useState<ScheduleEntry[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const roomId = profile?.id && otherUserId ? [profile.id, otherUserId].sort().join("-") : "";

  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!profile?.id || !otherUserId || !roomId) return;
    let mounted = true;

    const load = async () => {
      setLoading(true);
      setError(null);

      const { data: userProfile } = await supabase.from("profiles").select("*").eq("id", otherUserId).single();
      if (mounted) setOtherUser((userProfile as Profile) ?? null);
      if (!userProfile) {
        if (mounted) setLoading(false);
        return;
      }

      // Create the room and both memberships if this is the first contact (no-ops otherwise)
      await supabase.from("rooms").insert({ id: roomId, name: `DM_${roomId}`, is_public: false, created_by: profile.id });
      await supabase.from("room_members").insert({ room_id: roomId, user_id: profile.id });
      await supabase.from("room_members").insert({ room_id: roomId, user_id: otherUserId });

      const { data: msgs, error: msgError } = await supabase
        .from("messages")
        .select("*")
        .eq("room_id", roomId)
        .order("created_at", { ascending: true })
        .limit(120);

      if (msgError) {
        if (mounted) setError(msgError.message);
      } else if (mounted) {
        setMessages(Array.isArray(msgs) ? msgs : []);
      }

      // Context: circles and classes the two of you share
      const { data: myRoomsData } = await supabase.from("room_members").select("room_id").eq("user_id", profile.id);
      const { data: theirRoomsData } = await supabase.from("room_members").select("room_id").eq("user_id", otherUserId);
      const theirRoomIds = (theirRoomsData || []).map((r) => r.room_id);
      const mutualRoomIds = (myRoomsData || []).map((r) => r.room_id).filter((id) => id !== roomId && id !== "global" && theirRoomIds.includes(id));

      if (mutualRoomIds.length > 0) {
        const { data: mutuals } = await supabase.from("rooms").select("*").in("id", mutualRoomIds).eq("is_public", true);
        if (mounted && mutuals) setMutualRooms(mutuals);
      } else if (mounted) {
        setMutualRooms([]);
      }

      const { data: mySchedule } = await supabase.from("schedule").select("*").eq("user_id", profile.id);
      const { data: theirSchedule } = await supabase.from("schedule").select("*").eq("user_id", otherUserId);

      if (mySchedule && theirSchedule && mounted) {
        const seen = new Set<string>();
        setSharedClasses(
          mySchedule.filter((mine) => {
            const key = `${mine.subject}|${mine.type}`;
            if (seen.has(key)) return false;
            const shared = theirSchedule.some((theirs) => theirs.subject === mine.subject && theirs.type === mine.type);
            if (shared) seen.add(key);
            return shared;
          }),
        );
      }

      if (mounted) setLoading(false);

      // Opening the conversation marks it read
      await supabase.from("room_members").update({ last_read_at: new Date().toISOString() }).eq("room_id", roomId).eq("user_id", profile.id);
    };

    void load();

    // Clean up any stale channel (React Strict Mode / HMR)
    const channelName = `dm-${roomId}`;
    const stale = supabase.getChannels().find((ch) => ch.topic === `realtime:${channelName}`);
    if (stale) supabase.removeChannel(stale);

    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` }, (payload) => {
        const row = payload.new as unknown as ChatMessage;
        setMessages((current) => (current.some((item) => item.id === row.id) ? current : [...current, row]));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` }, (payload) => {
        const row = payload.new as unknown as ChatMessage;
        setMessages((current) => current.map((item) => (item.id === row.id ? row : item)));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` }, (payload) => {
        const deletedId = (payload.old as { id?: string } | null)?.id;
        if (!deletedId) return;
        setMessages((current) => current.filter((item) => item.id !== deletedId));
      })
      .subscribe((status) => {
        setSyncing(status !== "SUBSCRIBED");
      });

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, [profile?.id, otherUserId, roomId]);

  const handleDeleteMessage = async (messageId: string) => {
    if (!profile?.id) return;

    const previousMessages = [...messages];
    setMessages((current) => current.filter((msg) => msg.id !== messageId));

    const { error: deleteError } = await supabase.from("messages").delete().eq("id", messageId).eq("sender_id", profile.id);
    if (deleteError) {
      setError(deleteError.message);
      setMessages(previousMessages);
    }
  };

  const handleFileUpload = async (file: File) => {
    if (!profile?.id || !roomId) return;

    if (!file.type.startsWith("image/")) {
      setError("Only images can be sent in chat. For PDFs and other files, upload to the Vault and share the link.");
      return;
    }

    setSending(true);
    setError(null);

    const fileExt = file.name.split(".").pop();
    const filePath = `${roomId}/${Math.random().toString(36).substring(2, 15)}.${fileExt}`;
    const { error: uploadError } = await supabase.storage.from("chat-attachments").upload(filePath, file);

    if (uploadError) {
      setError(uploadError.message);
      setSending(false);
      return;
    }

    const { data: { publicUrl } } = supabase.storage.from("chat-attachments").getPublicUrl(filePath);
    const { error: insertError } = await supabase.from("messages").insert({
      room_id: roomId,
      sender_id: profile.id,
      content: `![image](${publicUrl})`,
      is_anon: false,
    });

    if (insertError) setError(insertError.message);
    setSending(false);
  };

  const handleSubmit = async () => {
    if (!inputText.trim() || !profile?.id || !roomId) return;
    setSending(true);
    setError(null);

    if (editingMessageId) {
      const { error: updateError } = await supabase
        .from("messages")
        .update({ content: inputText.trim(), is_edited: true })
        .eq("id", editingMessageId)
        .eq("sender_id", profile.id);

      if (updateError) setError(updateError.message);
      else {
        setInputText("");
        setEditingMessageId(null);
      }
    } else {
      const { error: insertError } = await supabase.from("messages").insert({
        room_id: roomId,
        sender_id: profile.id,
        content: inputText.trim(),
        is_anon: false,
      });
      if (insertError) setError(insertError.message);
      else setInputText("");
    }
    setSending(false);
  };

  if (loading || !profile) return <LoadingCard title="Opening conversation…" />;
  if (!otherUser) return <LockedScreen title="Person not found" description="This classmate doesn't exist, or their profile isn't visible to you." />;

  const firstName = otherUser.name.split(" ")[0];
  const icebreakers = [
    `Hey ${firstName}!`,
    sharedClasses.length > 0 ? `Ready for ${sharedClasses[0].subject}?` : "How are your classes going?",
    mutualRooms.length > 0 ? `Saw you in ${mutualRooms[0].name} too!` : "Want to study together sometime?",
  ];

  // Links shared in this conversation (most recent five)
  const attachments = messages
    .filter((m) => m.content.includes("http"))
    .map((m) => {
      const url = m.content.match(/https?:\/\/[^\s)]+/)?.[0] || "";
      return { id: m.id, url, title: decodeURIComponent(url.split("/").pop() || url), type: url.includes(".pdf") ? "pdf" : /\.(jpeg|jpg|gif|png|webp)$/i.test(url) ? "image" : "link" };
    })
    .filter((item) => item.url)
    .slice(-5);

  const openMenu = (event: React.MouseEvent, message: ChatMessage) => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({ x: Math.min(event.clientX, window.innerWidth - 200), y: Math.min(event.clientY, window.innerHeight - 150), message });
  };

  return (
    <div className="flex h-full min-h-0 flex-1">
      {/* Conversation */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[var(--border-default)] bg-[var(--bg-raised)] px-3">
          <Link href="/hub" aria-label="Back to conversations" className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)] md:hidden">
            <ArrowLeft size={18} />
          </Link>
          <Link href={`/profile/${otherUser.id}`} className="group flex min-w-0 items-center gap-3">
            <Avatar name={otherUser.name} src={otherUser.avatar_url} size={34} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold leading-tight text-[var(--fg-default)] group-hover:underline">{otherUser.name}</span>
              <span className="block truncate text-xs leading-tight text-[var(--fg-muted)]">
                {syncing ? "Connecting…" : (
                  <>
                    <span className="text-mono text-[0.6875rem]">{otherUser.roll_no}</span> · {otherUser.programme} {otherUser.batch_year}
                  </>
                )}
              </span>
            </span>
          </Link>
        </header>

        <section className="flex-1 overflow-y-auto bg-[var(--bg-inset)] px-3 py-4 sm:px-5" aria-label="Messages">
          <InlineAlert message={error} className="mb-3" />

          {messages.length === 0 ? (
            <div className="mx-auto mt-8 max-w-sm text-center">
              <Avatar name={otherUser.name} src={otherUser.avatar_url} size={64} className="mx-auto" />
              <h2 className="text-h2 mt-4">{otherUser.name}</h2>
              <p className="text-body mt-1.5">This is the start of your conversation with {firstName}.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {icebreakers.map((text) => (
                  <button
                    key={text}
                    type="button"
                    onClick={() => setInputText(text)}
                    className="rounded-full border border-[var(--border-default)] bg-[var(--bg-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--fg-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--fg-default)]"
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((message, index) => {
            const isMe = message.sender_id === profile.id;
            const label = dayLabel(message.created_at);
            const showDay = index === 0 || dayLabel(messages[index - 1].created_at) !== label;
            const grouped = !showDay && index > 0 && messages[index - 1].sender_id === message.sender_id;

            return (
              <Fragment key={message.id}>
                {showDay ? <DaySeparator label={label} /> : null}
                <article className={cn("group flex w-full items-center gap-1.5", isMe ? "justify-end" : "justify-start", grouped ? "mt-1" : "mt-3")}>
                  {isMe ? <MessageMenuButton onClick={(event) => openMenu(event, message)} /> : null}
                  <div
                    className={cn(
                      "max-w-[85%] px-3.5 py-2 text-[0.9375rem] md:max-w-[70%]",
                      isMe
                        ? "rounded-[var(--radius-xl)] rounded-br-[var(--radius-xs)] bg-[var(--accent)] text-[var(--accent-fg)]"
                        : "rounded-[var(--radius-xl)] rounded-bl-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-raised)] text-[var(--fg-default)]",
                    )}
                    onContextMenu={(event) => openMenu(event, message)}
                  >
                    <MessageDisplay content={message.content} />
                    <p className={cn("mt-1 flex items-center justify-end gap-1 text-[0.6875rem] tabular", isMe ? "opacity-70" : "text-[var(--fg-faint)]")}>
                      {message.is_edited ? <span>edited ·</span> : null}
                      <time dateTime={message.created_at}>{clockTime(message.created_at)}</time>
                      {isMe ? <CheckCheck size={12} aria-label="Sent" /> : null}
                    </p>
                  </div>
                  {!isMe ? <MessageMenuButton onClick={(event) => openMenu(event, message)} /> : null}
                </article>
              </Fragment>
            );
          })}
          <div ref={messagesEndRef} />
        </section>

        {contextMenu && (
          <div
            role="menu"
            className="fixed z-50 min-w-[180px] animate-scale-in rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-overlay)] p-1 shadow-[var(--elev-lg)]"
            style={{ top: contextMenu.y, left: contextMenu.x }}
          >
            <MenuItem
              icon={Copy}
              label="Copy text"
              onClick={() => {
                void navigator.clipboard.writeText(contextMenu.message.content);
                setContextMenu(null);
              }}
            />
            {contextMenu.message.sender_id === profile.id && (
              <>
                <MenuItem
                  icon={Pencil}
                  label="Edit message"
                  onClick={() => {
                    setEditingMessageId(contextMenu.message.id);
                    setInputText(contextMenu.message.content);
                    setContextMenu(null);
                  }}
                />
                <MenuItem
                  icon={Trash2}
                  label="Delete message"
                  danger
                  onClick={() => {
                    void handleDeleteMessage(contextMenu.message.id);
                    setContextMenu(null);
                  }}
                />
              </>
            )}
          </div>
        )}

        <ChatComposer
          value={inputText}
          onChange={setInputText}
          onSubmit={handleSubmit}
          sending={sending}
          placeholder={editingMessageId ? "Edit your message" : `Message ${firstName}`}
          editing={Boolean(editingMessageId)}
          onCancelEdit={() => {
            setEditingMessageId(null);
            setInputText("");
          }}
          onAttach={handleFileUpload}
        />
      </div>

      {/* Context column */}
      <aside className="hidden w-72 shrink-0 overflow-y-auto border-l border-[var(--border-default)] bg-[var(--bg-raised)] xl:block">
        <div className="border-b border-[var(--border-default)] p-5 text-center">
          <Avatar name={otherUser.name} src={otherUser.avatar_url} size={72} className="mx-auto" />
          <h2 className="text-h2 mt-3">{otherUser.name}</h2>
          <p className="text-mono mt-1 text-[0.75rem] text-[var(--fg-muted)]">{otherUser.roll_no}</p>
          <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
            {otherUser.programme} · batch of {otherUser.batch_year}
          </p>
          <Link href={`/profile/${otherUser.id}`} className="mt-3 inline-block text-xs font-semibold text-[var(--accent)] hover:underline">
            View profile
          </Link>
        </div>

        <div className="space-y-6 p-4">
          <ContextSection icon={Users2} title="Circles you share" empty="No circles in common yet.">
            {mutualRooms.map((room) => (
              <Link key={room.id} href={`/groups/${room.id}`} className="flex items-center gap-2.5 rounded-[var(--radius-md)] px-2 py-1.5 transition-colors hover:bg-[var(--bg-subtle)]">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--mod-groups)]/12 text-[var(--mod-groups)]">
                  <Users2 size={13} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[0.8125rem] font-semibold text-[var(--fg-default)]">{room.name}</span>
                  {room.location ? <span className="block truncate text-[0.6875rem] text-[var(--fg-muted)]">{room.location}</span> : null}
                </span>
              </Link>
            ))}
          </ContextSection>

          <ContextSection icon={BookOpen} title="Classes you share" empty="No classes in common on your timetables.">
            {sharedClasses.map((cls) => (
              <div key={cls.id} className="rounded-[var(--radius-md)] px-2 py-1.5">
                <p className="truncate text-[0.8125rem] font-semibold text-[var(--fg-default)]">{cls.subject}</p>
                <p className="truncate text-[0.6875rem] text-[var(--fg-muted)]">{cls.type}</p>
              </div>
            ))}
          </ContextSection>

          <ContextSection icon={LinkIcon} title="Shared links" empty="No links shared yet.">
            {attachments.map((item) => (
              <a key={item.id} href={item.url} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 rounded-[var(--radius-md)] px-2 py-1.5 transition-colors hover:bg-[var(--bg-subtle)]">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--info-muted)] text-[var(--info)]">
                  {item.type === "pdf" ? <FileText size={13} /> : item.type === "image" ? <ImageIcon size={13} /> : <LinkIcon size={13} />}
                </span>
                <span className="truncate text-xs font-semibold text-[var(--fg-default)]">{item.title}</span>
              </a>
            ))}
          </ContextSection>
        </div>
      </aside>
    </div>
  );
}

/** Opens the message menu; right-click on the bubble does the same. */
function MessageMenuButton({ onClick }: { onClick: (event: React.MouseEvent) => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Message actions"
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-faint)] opacity-0 transition-opacity hover:bg-[var(--tint-3)] hover:text-[var(--fg-default)] focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
    >
      <MoreHorizontal size={15} />
    </button>
  );
}

function MenuItem({ icon: Icon, label, onClick, danger }: { icon: typeof Copy; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-left text-[0.8125rem] font-medium transition-colors",
        danger ? "text-[var(--error)] hover:bg-[var(--error-muted)]" : "text-[var(--fg-default)] hover:bg-[var(--bg-subtle)]",
      )}
    >
      <Icon size={14} />
      {label}
    </button>
  );
}

function ContextSection({ icon: Icon, title, empty, children }: { icon: typeof Copy; title: string; empty: string; children: React.ReactNode }) {
  const items = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
  return (
    <section>
      <h3 className="text-overline mb-2 flex items-center gap-1.5 px-2 text-[0.625rem] text-[var(--fg-faint)]">
        <Icon size={12} /> {title}
      </h3>
      {items.length === 0 ? <p className="px-2 text-xs text-[var(--fg-faint)]">{empty}</p> : <div className="space-y-0.5">{children}</div>}
    </section>
  );
}
