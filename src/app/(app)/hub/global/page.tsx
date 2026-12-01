"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Hash, Trash2 } from "lucide-react";
import { ChatComposer, DaySeparator, bubbleShape, clockTime, dayLabel } from "@/components/chat/ChatParts";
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
    <div className="flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-sheet)]">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--border-subtle)] px-2 sm:px-4">
        <Link href="/hub" aria-label="Back to chats" className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--fg-muted)] transition-colors hover:bg-[var(--nav-hover)] hover:text-[var(--fg-default)] md:hidden">
          <ArrowLeft size={20} />
        </Link>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--fg-default)] text-[var(--bg-base)]">
          <Hash size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[0.9375rem] font-semibold leading-tight">Global Hub</h1>
          <p className="truncate text-[0.8125rem] leading-tight text-[var(--fg-muted)]">
            {syncing ? "Connecting…" : participantCount > 0 ? `${participantCount} ${participantCount === 1 ? "person" : "people"} talking` : "Department-wide channel"}
          </p>
        </div>
      </header>

      <section className="flex-1 overflow-y-auto px-3 pb-4 sm:px-6" aria-label="Messages">
        {loading ? <LoadingCard title="Loading messages…" /> : null}
        <InlineAlert message={error} className="mt-3" />

        {!loading && messages.length === 0 ? (
          <p className="mt-14 text-center text-[0.9375rem] text-[var(--fg-muted)]">Nobody has posted here yet. Say hello to the department.</p>
        ) : null}

        {!loading &&
          messages.map((message, index) => {
            const mine = message.sender_id === profile.id;
            const alias = message.sender?.name || message.sender?.roll_no || "Unknown";
            const label = dayLabel(message.created_at);
            const prev = messages[index - 1];
            const next = messages[index + 1];
            const showDay = !prev || dayLabel(prev.created_at) !== label;
            const first = showDay || prev.sender_id !== message.sender_id;
            const last = !next || next.sender_id !== message.sender_id || dayLabel(next.created_at) !== label;

            return (
              <Fragment key={message.id}>
                {showDay ? <DaySeparator label={label} /> : null}
                <article className={cn("group flex items-end gap-2", mine ? "justify-end" : "justify-start", first ? "mt-3" : "mt-0.5")}>
                  {!mine ? (
                    last ? (
                      <Link href={`/profile/${message.sender_id}`} aria-label={`${alias}'s profile`} className="shrink-0">
                        <Avatar name={alias} src={message.sender?.avatar_url} size={34} />
                      </Link>
                    ) : (
                      <span className="w-[34px] shrink-0" />
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDeleteMessage(message.id)}
                      aria-label="Delete message"
                      title="Delete message"
                      className="mb-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--fg-faint)] opacity-0 transition-opacity hover:bg-[var(--error-muted)] hover:text-[var(--error)] focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}

                  <div
                    className={cn(
                      "max-w-[80%] px-4 py-2.5 text-[0.9375rem] md:max-w-[62%]",
                      bubbleShape(mine, first, last),
                      mine ? "bg-[var(--accent)] text-[var(--accent-fg)]" : "bg-[var(--bubble-in)] text-[var(--fg-default)]",
                    )}
                  >
                    {!mine && first ? (
                      <Link href={`/profile/${message.sender_id}`} className="mb-0.5 block text-[0.8125rem] font-semibold hover:underline">
                        {alias}
                      </Link>
                    ) : null}
                    <MessageDisplay content={message.content} />
                    <p className={cn("-mb-0.5 mt-1 text-right text-[0.6875rem] tabular", mine ? "opacity-70" : "text-[var(--fg-muted)]")}>
                      <time dateTime={message.created_at}>{clockTime(message.created_at)}</time>
                    </p>
                  </div>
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
