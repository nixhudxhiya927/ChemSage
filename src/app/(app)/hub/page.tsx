"use client";

import { ButtonLink } from "@/components/ui/Button";
import { useHub } from "./HubContext";
import { Bar } from "./ThreadParts";

/**
 * The open region with no chat chosen states who is waiting: "2 unread from Meera
 * Subramanian." with Open chat, or "No chat open." when nothing is unread.
 */
export default function HubIndexPage() {
  const { chats, loading, markRead } = useHub();

  // Newest first, so Open chat lands on the latest unread conversation
  const waiting = chats
    .filter((chat) => chat.unreadCount > 0)
    .sort((a, b) => new Date(b.lastMessage?.created_at ?? 0).getTime() - new Date(a.lastMessage?.created_at ?? 0).getTime());
  const total = waiting.reduce((sum, chat) => sum + chat.unreadCount, 0);

  let sentence = "No chat open.";
  if (waiting.length === 1) sentence = `${total} unread from ${waiting[0].name}.`;
  else if (waiting.length === 2) sentence = `${total} unread from ${waiting[0].name} and ${waiting[1].name}.`;
  else if (waiting.length > 2) sentence = `${total} unread from ${waiting[0].name} and ${waiting.length - 1} others.`;

  return (
    <section aria-label="Open chat" className="flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      {loading && chats.length === 0 ? (
        <div role="status" aria-label="Loading chats" className="flex flex-col items-center gap-3">
          <Bar className="h-5 w-60 rounded-[var(--radius-bar)]" />
          <Bar className="h-11 w-28 rounded-full" />
        </div>
      ) : (
        <>
          <p className="text-sm text-[var(--text)] tabular">{sentence}</p>
          {waiting.length > 0 ? (
            <ButtonLink href={waiting[0].href} variant="secondary" onClick={() => markRead(waiting[0].roomId, false)}>
              Open chat
            </ButtonLink>
          ) : null}
        </>
      )}
    </section>
  );
}
