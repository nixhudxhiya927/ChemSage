"use client";

import Link from "next/link";
import { Fragment } from "react";
import { Copy, Ellipsis, Pin, PinOff, Trash2 } from "lucide-react";
import { bubbleShape, DaySeparator, dayLabel } from "@/components/chat/ChatParts";
import { Avatar } from "@/components/ui/Avatar";
import { MessageDisplay } from "@/components/ui/MessageDisplay";
import { clockTime, cn } from "@/lib/utils";
import type { ThreadMessage } from "./circles";
import { Menu, type MenuAction } from "./Menu";

/**
 * A circle's thread, drawn like the direct chats: incoming bubbles on the pale neutral, your
 * own in ink with white text, grouped corners per sender run, a sticky date chip, and the
 * time under the last bubble of each run. In a circle the first bubble of a run also shows
 * the sender's 32px disc and name at 12/500.
 */
export function CircleThread({
  messages,
  meId,
  unread,
  canPin,
  onCopy,
  onTogglePin,
  onDelete,
  onRetry,
}: {
  messages: ThreadMessage[];
  meId: string;
  /** The "2 unread" rule, drawn before the first post that arrived since your last visit */
  unread?: { beforeId: string; count: number } | null;
  canPin: boolean;
  onCopy: (message: ThreadMessage) => void;
  onTogglePin: (message: ThreadMessage) => void;
  onDelete: (message: ThreadMessage) => void;
  onRetry: (message: ThreadMessage) => void;
}) {
  return (
    <>
      {messages.map((message, index) => {
        const mine = message.sender_id === meId;
        const label = dayLabel(message.created_at);
        const prev = messages[index - 1];
        const next = messages[index + 1];
        const showDay = !prev || dayLabel(prev.created_at) !== label;
        const showRule = Boolean(unread && message.id === unread.beforeId);
        // The unread rule breaks a run, as a new day does
        const first = showDay || showRule || prev.sender_id !== message.sender_id;
        const last =
          !next || next.sender_id !== message.sender_id || dayLabel(next.created_at) !== label || next.id === unread?.beforeId;
        const name = message.sender?.name || "Classmate";
        const local = Boolean(message._status);

        const actions: MenuAction[] = [{ label: "Copy text", icon: Copy, onSelect: () => onCopy(message) }];
        if (canPin && !local) {
          actions.push(
            message.is_pinned
              ? { label: "Unpin", icon: PinOff, onSelect: () => onTogglePin(message) }
              : { label: "Pin", icon: Pin, onSelect: () => onTogglePin(message) },
          );
        }
        if (mine && message._status !== "sending") {
          actions.push({ label: "Delete", icon: Trash2, danger: true, onSelect: () => onDelete(message) });
        }

        const meta = [
          message.is_pinned ? "Pinned" : "",
          message._status === "sending" ? "Sending" : last && !local ? clockTime(message.created_at) : "",
          message.is_edited ? "edited" : "",
        ]
          .filter(Boolean)
          .join(", ");

        return (
          <Fragment key={message._key ?? message.id}>
            {showDay ? <DaySeparator label={label} /> : null}
            {showRule && unread ? <UnreadRule count={unread.count} /> : null}
            <article
              className={cn(
                "group flex gap-2",
                mine ? "justify-end" : "justify-start",
                first ? "mt-4" : "mt-0.5",
                message._fresh && "animate-row-in",
              )}
            >
              {!mine ? (
                <div className="w-8 shrink-0">
                  {first ? (
                    <Link
                      href={`/profile/${message.sender_id}`}
                      aria-label={`${name}, profile`}
                      className="-m-1.5 flex h-11 w-11 items-center justify-center rounded-full"
                    >
                      <Avatar name={name} src={message.sender?.avatar_url} size={32} />
                    </Link>
                  ) : null}
                </div>
              ) : null}

              <div className={cn("flex min-w-0 max-w-[85%] flex-col md:max-w-[70%]", mine ? "items-end" : "items-start")}>
                {!mine && first ? <p className="mb-1 px-1 text-xs font-medium text-[var(--text)]">{name}</p> : null}
                <div className={cn("flex min-w-0 max-w-full items-center gap-1", mine && "flex-row-reverse")}>
                  <div
                    className={cn(
                      "min-w-0 px-4 py-2.5 text-sm",
                      bubbleShape(mine, first, last),
                      mine ? "bg-[var(--bubble-out)] text-[var(--bubble-out-ink)]" : "bg-[var(--bubble-in)] text-[var(--text)]",
                      message._status === "sending" && "opacity-70",
                    )}
                  >
                    <MessageDisplay content={message.content} />
                  </div>
                  <Menu
                    label={mine ? "Actions for your message" : `Actions for ${name}'s message`}
                    icon={Ellipsis}
                    actions={actions}
                    triggerClassName="-my-1 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100"
                  />
                </div>
                {meta ? <p className="mt-1 px-1 text-xs text-[var(--muted)] tabular">{meta}</p> : null}
                {message._status === "failed" ? (
                  <p className="flex items-center gap-2 px-1 text-xs text-[var(--negative)]">
                    Not sent.
                    <button type="button" onClick={() => onRetry(message)} className="text-link -my-3 text-xs">
                      Retry
                    </button>
                  </p>
                ) : null}
              </div>
            </article>
          </Fragment>
        );
      })}
    </>
  );
}

/** "2 unread" on a 1px rule, as in the direct chats. */
function UnreadRule({ count }: { count: number }) {
  return (
    <div data-unread-divider role="separator" aria-label={`${count} unread`} className="mt-4 flex items-center gap-3">
      <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
      <span className="text-xs text-[var(--muted)] tabular">{count} unread</span>
      <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
    </div>
  );
}

/** The thread while loading: grey bubble bars at real sizes, alternating sides. */
export function ThreadSkeleton() {
  const rows: Array<{ mine: boolean; width: string }> = [
    { mine: false, width: "w-64" },
    { mine: false, width: "w-48" },
    { mine: false, width: "w-72" },
    { mine: true, width: "w-56" },
    { mine: false, width: "w-60" },
    { mine: true, width: "w-44" },
  ];
  return (
    <div aria-hidden="true" className="space-y-3 pt-6">
      {rows.map((row, index) => (
        <div key={index} className={cn("flex items-end gap-2", row.mine ? "justify-end" : "justify-start")}>
          {!row.mine ? <span className="size-8 shrink-0 rounded-full bg-[var(--rule)]" /> : null}
          <span
            className={cn(
              "block h-10 max-w-[70%] animate-skeleton rounded-[var(--radius-card)] bg-[var(--rule)] motion-reduce:animate-none",
              row.width,
            )}
          />
        </div>
      ))}
    </div>
  );
}
