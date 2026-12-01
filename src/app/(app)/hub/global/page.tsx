"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Hash, Trash2 } from "lucide-react";
import { ChatComposer, DaySeparator, clockTime, dayLabel } from "@/components/chat/ChatParts";
import { Avatar } from "@/components/ui/Avatar";
import { InlineAlert, LoadingCard, LockedScreen } from "@/components/ui/Feedback";
import { MessageDisplay } from "@/components/ui/MessageDisplay";
import { createClientComponentClient } from "@/lib/supabase";
import type { ChatMessage, Profile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";

const supabase = createClientComponentClient();
const roomId = "global";

export default function GlobalHubPage() {
  const { profile } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [syncing, setSyncing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!profile || profile.status !== "active") return;

    let mounted = true;

    const hydrateWithSenders = async (rows: ChatMessage[]) => {
      const senderIds = Array.from(new Set(rows.map((row) => row.sender_id)));
      const { data: senders } = senderIds.length
        ? await supabase.from("profiles").select("id, name, roll_no, programme, batch_year, avatar_url").in("id", senderIds)
        : { data: [] };
      const senderMap = new Map((Array.isArray(senders) ? senders : []).map((sender) => [sender.id, sender]));
      return rows.map((row) => ({ ...row, sender: senderMap.get(row.sender_id) }));
    };

    const load = async () => {
      setLoading(true);
      setError(null);

      await supabase.from("room_members").insert({ room_id: roomId, user_id: profile.id });
      const { data, error: loadError } = await supabase
        .from("messages")
        .select("id, room_id, sender_id, content, is_anon, created_at")
        .eq("room_id", roomId)
        .order("created_at", { ascending: true })
        .limit(120);

      if (loadError) {
        if (mounted) {
          setError(loadError.message);
          setLoading(false);
        }
        return;
      }

      const enriched = await hydrateWithSenders(Array.isArray(data) ? data : []);
      if (mounted) {
        setMessages(enriched);
        setLoading(false);
      }
    };

    void load();

    // Clean up any stale channel (React Strict Mode / HMR)
    const channelName = `msg-${roomId}`;
    const stale = supabase.getChannels().find((ch) => ch.topic === `realtime:${channelName}`);
    if (stale) supabase.removeChannel(stale);

    const channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` },
        async (payload) => {
          const row = payload.new as unknown as ChatMessage;
          const { data: sender } = await supabase
            .from("profiles")
            .select("id, name, roll_no, programme, batch_year, avatar_url")
            .eq("id", row.sender_id)
            .single();

          setMessages((current) => {
            if (current.some((item) => item.id === row.id)) return current;
            return [...current, { ...row, sender: (sender as Profile) ?? undefined }];
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` },
        (payload) => {
          const deletedId = (payload.old as { id?: string } | null)?.id;
          if (!deletedId) return;
          setMessages((current) => current.filter((item) => item.id !== deletedId));
        },
      )
      .subscribe((status) => {
        setSyncing(status !== "SUBSCRIBED");
      });

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, [profile]);

  const participantCount = useMemo(() => new Set(messages.map((message) => message.sender_id)).size, [messages]);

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

  const handleSendMessage = async () => {
    if (!profile?.id || !inputText.trim()) return;

    setSending(true);
    setError(null);

    const { error: insertError } = await supabase.from("messages").insert({
      room_id: roomId,
      sender_id: profile.id,
      content: inputText.trim(),
      is_anon: false,
    });

    if (insertError) setError(insertError.message);
    else setInputText("");
    setSending(false);
  };

  if (!profile) return <LoadingCard />;
  if (profile.status !== "active") {
    return <LockedScreen title="Chats locked" description="Only approved accounts can join the conversation. You'll get in as soon as an admin approves you." />;
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[var(--border-default)] bg-[var(--bg-raised)] px-3">
        <Link href="/hub" aria-label="Back to conversations" className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)] md:hidden">
          <ArrowLeft size={18} />
        </Link>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--mod-hub)]/12 text-[var(--mod-hub)]">
          <Hash size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold leading-tight text-[var(--fg-default)]">Global Hub</h1>
          <p className="truncate text-xs leading-tight text-[var(--fg-muted)]">
            {participantCount > 0 ? `${participantCount} ${participantCount === 1 ? "person" : "people"} in this conversation` : "Department-wide channel"}
          </p>
        </div>
        <span
          className={cn(
            "text-overline flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-1 text-[0.625rem]",
            syncing ? "border-[var(--warning-border)] text-[var(--warning)]" : "border-[var(--success-border)] text-[var(--success)]",
          )}
        >
          <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", syncing ? "bg-[var(--warning)]" : "bg-[var(--success)]")} />
          {syncing ? "Connecting" : "Live"}
        </span>
      </header>

      <section className="flex-1 overflow-y-auto bg-[var(--bg-inset)] px-3 py-4 sm:px-5" aria-label="Messages">
        {loading ? <LoadingCard title="Loading messages…" /> : null}
        <InlineAlert message={error} className="mb-3" />

        {!loading && messages.length === 0 ? (
          <p className="mt-10 text-center text-[0.8125rem] text-[var(--fg-muted)]">Nobody has posted here yet. Say hello to the department.</p>
        ) : null}

        {!loading &&
          messages.map((message, index) => {
            const isMe = message.sender_id === profile.id;
            const alias = message.sender?.name || message.sender?.roll_no || "Unknown";
            const label = dayLabel(message.created_at);
            const showDay = index === 0 || dayLabel(messages[index - 1].created_at) !== label;
            const grouped = !showDay && index > 0 && messages[index - 1].sender_id === message.sender_id;

            return (
              <Fragment key={message.id}>
                {showDay ? <DaySeparator label={label} /> : null}
                <article className={cn("group flex items-end gap-2", isMe ? "flex-row-reverse" : "flex-row", grouped ? "mt-1" : "mt-3.5")}>
                  {!isMe ? (
                    grouped ? <span className="w-8 shrink-0" /> : (
                      <Link href={`/profile/${message.sender_id}`} aria-label={`${alias}'s profile`} className="shrink-0">
                        <Avatar name={alias} src={message.sender?.avatar_url} size={32} />
                      </Link>
                    )
                  ) : null}

                  <div className={cn("flex max-w-[85%] flex-col md:max-w-[70%]", isMe ? "items-end" : "items-start")}>
                    {!isMe && !grouped ? (
                      <Link href={`/profile/${message.sender_id}`} className="mb-1 px-1 text-xs font-semibold text-[var(--fg-muted)] hover:text-[var(--fg-default)] hover:underline">
                        {alias}
                      </Link>
                    ) : null}
                    <div
                      className={cn(
                        "px-3.5 py-2 text-[0.9375rem]",
                        isMe
                          ? "rounded-[var(--radius-xl)] rounded-br-[var(--radius-xs)] bg-[var(--accent)] text-[var(--accent-fg)]"
                          : "rounded-[var(--radius-xl)] rounded-bl-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-raised)] text-[var(--fg-default)]",
                      )}
                    >
                      <MessageDisplay content={message.content} />
                      <p className={cn("mt-1 text-right text-[0.6875rem] tabular", isMe ? "opacity-70" : "text-[var(--fg-faint)]")}>
                        <time dateTime={message.created_at}>{clockTime(message.created_at)}</time>
                      </p>
                    </div>
                  </div>

                  {isMe ? (
                    <button
                      type="button"
                      onClick={() => handleDeleteMessage(message.id)}
                      aria-label="Delete message"
                      title="Delete message"
                      className="mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-faint)] opacity-0 transition-opacity hover:bg-[var(--error-muted)] hover:text-[var(--error)] focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    >
                      <Trash2 size={14} />
                    </button>
                  ) : null}
                </article>
              </Fragment>
            );
          })}
        <div ref={messagesEndRef} />
      </section>

      <ChatComposer value={inputText} onChange={setInputText} onSubmit={handleSendMessage} sending={sending} placeholder="Message the department" />
    </div>
  );
}
