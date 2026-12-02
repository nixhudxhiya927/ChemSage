"use client";

/**
 * The pieces a conversation is built from, shared by direct chats and the Global Hub:
 * the 64px header, the thread (day sections with sticky date chips, grouped bubbles, the
 * unread rule, failed sends), the side column that becomes a sheet on narrow sheets, and
 * the floating message menu.
 */

import Link from "next/link";
import { Fragment, useEffect, useLayoutEffect, useRef } from "react";
import { ArrowLeft, MoreHorizontal, X, type LucideIcon } from "lucide-react";
import { DaySeparator, bubbleShape, clockTime, dayLabel } from "@/components/chat/ChatParts";
import { Avatar } from "@/components/ui/Avatar";
import { ErrorBlock } from "@/components/ui/Feedback";
import { MessageDisplay } from "@/components/ui/MessageDisplay";
import type { ChatMessage } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";
import { useHub } from "./HubContext";

/* ═══ Types and pure helpers ════════════════════════════════════════════════ */

/** A message as the thread holds it: confirmed rows, plus sends in flight or failed. */
export type ThreadMessage = ChatMessage & {
  status?: "sending" | "failed";
  /** Arrived after the thread opened: fades in and rises once */
  fresh?: boolean;
  /** Stable key across the swap from the optimistic row to the stored one */
  clientKey?: string;
};

export interface UnreadDivider {
  beforeId: string;
  count: number;
}

/** Messages from one sender less than 5 minutes apart read as one group. */
const GROUP_GAP_MS = 5 * 60_000;
const at = (iso: string) => new Date(iso).getTime();
const dayKey = (iso: string) => new Date(iso).toDateString();

interface ThreadItem {
  message: ThreadMessage;
  first: boolean;
  last: boolean;
}

export function groupThread(messages: ThreadMessage[], dividerBeforeId?: string | null) {
  const days: Array<{ key: string; label: string; items: ThreadItem[] }> = [];
  const joins = (earlier: ThreadMessage | undefined, later: ThreadMessage | undefined) =>
    Boolean(
      earlier &&
        later &&
        dayKey(earlier.created_at) === dayKey(later.created_at) &&
        earlier.sender_id === later.sender_id &&
        at(later.created_at) - at(earlier.created_at) <= GROUP_GAP_MS &&
        later.id !== dividerBeforeId,
    );

  messages.forEach((message, index) => {
    const prev = messages[index - 1];
    const next = messages[index + 1];
    if (!prev || dayKey(prev.created_at) !== dayKey(message.created_at)) {
      const key = dayKey(message.created_at);
      days.push({ key: days.some((day) => day.key === key) ? `${key}-${index}` : key, label: dayLabel(message.created_at), items: [] });
    }
    days[days.length - 1].items.push({ message, first: !joins(prev, message), last: !joins(message, next) });
  });
  return days;
}

/** "active 6 min ago", "active yesterday", "active Monday" */
export function activeLabel(iso?: string | null) {
  const ago = timeAgo(iso);
  if (!ago) return "";
  if (ago === "Just now") return "active just now";
  if (ago === "Yesterday") return "active yesterday";
  return `active ${ago}`;
}

/** Chat previews show words, not Markdown syntax. */
export function plainPreview(content: string) {
  if (/^!\[[^\]]*\]\([^)]*\)\s*$/.test(content.trim())) return "Photo";
  return content
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "Photo")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/* ═══ Small parts ═══════════════════════════════════════════════════════════ */

/** A flat grey bar at the real size of what it stands in for. Pass the radius. */
export function Bar({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("block shrink-0 animate-skeleton bg-[var(--rule)] motion-reduce:animate-none", className)} />;
}

/** A round 44px link with a 36px circle drawn inside, like IconButton. */
export const iconLinkClasses =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-4 border-transparent bg-clip-padding text-[var(--muted)] transition-[background-color,color,transform] duration-[var(--t-ui)] ease-[var(--ease-out)] hover:bg-[var(--hover)] hover:text-[var(--text)] active:scale-[0.985]";

/* ═══ Header ════════════════════════════════════════════════════════════════ */

/**
 * 64px: Back (one region at a time only), a 40px disc, the name at 14/600 over a 12px muted
 * subline, and the details toggle. The name is the view's h1 when the list is off screen.
 */
export function ThreadHeader({
  title,
  subline,
  avatar,
  action,
}: {
  title: React.ReactNode;
  subline?: React.ReactNode;
  avatar: React.ReactNode;
  action?: React.ReactNode;
}) {
  const { compact } = useHub();
  const Heading = compact ? "h1" : "h2";
  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b border-[var(--border)] pl-1 pr-2 @min-[640px]/hub:pl-4">
      <Link href="/hub" aria-label="Back to chats" className={cn(iconLinkClasses, "@min-[640px]/hub:hidden")}>
        <ArrowLeft size={16} strokeWidth={1.5} />
      </Link>
      {avatar}
      <div className="min-w-0 flex-1 pl-1">
        <Heading className="text-h2 truncate">{title}</Heading>
        {subline ? <p className="truncate text-xs text-[var(--muted)]">{subline}</p> : null}
      </div>
      {action}
    </header>
  );
}

/** A conversation that can't open (not found, locked, failed): one sentence and one way on. */
export function ThreadNotice({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  const { compact } = useHub();
  const Heading = compact ? "h1" : "h2";
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-16 shrink-0 items-center px-1 @min-[640px]/hub:hidden">
        <Link href="/hub" aria-label="Back to chats" className={iconLinkClasses}>
          <ArrowLeft size={16} strokeWidth={1.5} />
        </Link>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 pb-16 text-center">
        <Heading className="text-h2">{title}</Heading>
        {body ? <p className="text-body max-w-sm">{body}</p> : null}
        {action}
      </div>
    </div>
  );
}

/**
 * The header while the person loads. When the chat list already knows the name it shows at
 * once; otherwise grey bars stand in, with the heading kept for screen readers so a phone
 * view is never without its h1.
 */
export function ThreadHeaderSkeleton({ title }: { title?: string }) {
  const { compact } = useHub();
  const Heading = compact ? "h1" : "h2";
  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b border-[var(--border)] pl-1 pr-2 @min-[640px]/hub:pl-4">
      <Link href="/hub" aria-label="Back to chats" className={cn(iconLinkClasses, "@min-[640px]/hub:hidden")}>
        <ArrowLeft size={16} strokeWidth={1.5} />
      </Link>
      {title ? <Avatar name={title} size={40} /> : <Bar className="h-10 w-10 rounded-full" />}
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 pl-1" role="status" aria-label="Loading chat">
        {title ? <Heading className="text-h2 truncate">{title}</Heading> : <Heading className="sr-only">Opening chat</Heading>}
        {title ? null : <Bar className="h-4 w-40 rounded-[var(--radius-bar)]" />}
        <Bar className="h-3 w-56 max-w-full rounded-[var(--radius-bar)]" />
      </span>
    </header>
  );
}

/* ═══ Thread ════════════════════════════════════════════════════════════════ */

const SKELETON_BUBBLES = [
  { mine: false, className: "h-10 w-56" },
  { mine: true, className: "h-10 w-44" },
  { mine: false, className: "h-16 w-72" },
  { mine: true, className: "h-10 w-52" },
];

interface ThreadViewProps {
  messages: ThreadMessage[];
  myId: string;
  ready: boolean;
  /** Shows a 32px disc and the sender's name on the first bubble of each group (channels) */
  showSenders?: boolean;
  divider?: UnreadDivider | null;
  error?: string | null;
  errorWhat?: string;
  lastUpdated?: string | null;
  onRetryLoad?: () => void;
  empty?: React.ReactNode;
  /** The message whose action menu is open, for its button's aria-expanded */
  menuFor?: string | null;
  onOpenMenu: (message: ThreadMessage, event: React.MouseEvent<HTMLElement>) => void;
  onRetrySend: (message: ThreadMessage) => void;
}

/**
 * Day sections, each with its sticky chip, on a 720px measure. Opens at the unread rule (or the
 * newest message) and follows new messages only when you were already at the bottom.
 */
export function ThreadView({
  messages,
  myId,
  ready,
  showSenders,
  divider,
  error,
  errorWhat = "messages",
  lastUpdated,
  onRetryLoad,
  empty,
  menuFor,
  onOpenMenu,
  onRetrySend,
}: ThreadViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const placedRef = useRef(false);

  useLayoutEffect(() => {
    const node = scrollRef.current;
    if (!node || !ready || messages.length === 0) return;
    if (!placedRef.current) {
      placedRef.current = true;
      const rule = node.querySelector<HTMLElement>("[data-unread-divider]");
      node.scrollTop = rule ? Math.max(0, rule.offsetTop - 56) : node.scrollHeight;
      atBottomRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 96;
      return;
    }
    const newest = messages[messages.length - 1];
    if (atBottomRef.current || (newest.sender_id === myId && newest.fresh)) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      node.scrollTo({ top: node.scrollHeight, behavior: reduce ? "auto" : "smooth" });
    }
  }, [messages, ready, myId]);

  const days = groupThread(messages, divider?.beforeId);

  return (
    <div
      ref={scrollRef}
      onScroll={(event) => {
        const node = event.currentTarget;
        atBottomRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 96;
      }}
      role="log"
      aria-label="Messages"
      aria-busy={!ready || undefined}
      className="relative min-h-0 flex-1 overflow-y-auto"
    >
      <div className="mx-auto w-full max-w-[720px] px-3 pb-4 sm:px-4">
        {error ? (
          <ErrorBlock what={errorWhat} lastUpdated={lastUpdated ?? undefined} onRetry={onRetryLoad} className={cn("pt-4", messages.length === 0 && "justify-center pt-16")} />
        ) : null}

        {!ready ? (
          <div className="flex flex-col gap-3 pt-14">
            {SKELETON_BUBBLES.map((bubble, index) => (
              <div key={index} className={cn("flex", bubble.mine ? "justify-end" : "justify-start")}>
                <Bar className={cn(bubble.className, "max-w-[75%] rounded-[var(--radius-card)]")} />
              </div>
            ))}
          </div>
        ) : null}

        {ready && !error && messages.length === 0 ? <div className="flex flex-col items-center gap-3 pt-16 text-center">{empty}</div> : null}

        {ready
          ? days.map((day) => (
              <section key={day.key} aria-label={day.label}>
                <DaySeparator label={day.label} />
                {day.items.map(({ message, first, last }) => (
                  <Fragment key={message.clientKey ?? message.id}>
                    {divider && message.id === divider.beforeId ? <UnreadRule count={divider.count} /> : null}
                    <MessageRow
                      message={message}
                      mine={message.sender_id === myId}
                      first={first}
                      last={last}
                      showSender={Boolean(showSenders)}
                      menuOpen={Boolean(menuFor) && menuFor === (message.clientKey ?? message.id)}
                      onOpenMenu={onOpenMenu}
                      onRetrySend={onRetrySend}
                    />
                  </Fragment>
                ))}
              </section>
            ))
          : null}
      </div>
    </div>
  );
}

/** "2 unread" on a 1px rule, before the first message that arrived since you last read. */
function UnreadRule({ count }: { count: number }) {
  return (
    <div data-unread-divider role="separator" aria-label={`${count} unread`} className="my-4 flex items-center gap-3">
      <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
      <span className="text-xs text-[var(--muted)] tabular">{count} unread</span>
      <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
    </div>
  );
}

function MessageRow({
  message,
  mine,
  first,
  last,
  showSender,
  menuOpen,
  onOpenMenu,
  onRetrySend,
}: {
  message: ThreadMessage;
  mine: boolean;
  first: boolean;
  last: boolean;
  showSender: boolean;
  menuOpen: boolean;
  onOpenMenu: ThreadViewProps["onOpenMenu"];
  onRetrySend: ThreadViewProps["onRetrySend"];
}) {
  const failed = message.status === "failed";
  const sending = message.status === "sending";
  const gutter = showSender && !mine;
  const senderName = message.sender?.name || message.sender?.roll_no || "Unknown";
  const meta = [message.is_edited ? "Edited" : null, last && !sending && !failed ? clockTime(message.created_at) : null].filter(Boolean).join(", ");

  return (
    <div className={cn(first ? "mt-3" : "mt-0.5", message.fresh && "animate-row-in")}>
      {gutter && first ? <p className="mb-1 ml-10 truncate text-xs font-medium text-[var(--muted)]">{senderName}</p> : null}
      <div className={cn("group/msg flex items-start gap-2", mine ? "flex-row-reverse" : "flex-row")}>
        {gutter ? (
          first ? (
            <Link href={`/profile/${message.sender_id}`} aria-label={`${senderName}, profile`} className="-m-1.5 shrink-0 rounded-full p-1.5">
              <Avatar name={senderName} src={message.sender?.avatar_url} size={32} />
            </Link>
          ) : (
            <span className="w-8 shrink-0" aria-hidden="true" />
          )
        ) : null}

        <div
          title={clockTime(message.created_at)}
          onContextMenu={(event) => onOpenMenu(message, event)}
          className={cn(
            "min-w-0 max-w-[85%] px-3.5 py-2.5 text-sm sm:max-w-[75%]",
            bubbleShape(mine, first, last),
            mine ? "bg-[var(--primary)] text-[var(--primary-ink)]" : "bg-[var(--pill-neutral-bg)] text-[var(--text)]",
            (failed || sending) && "opacity-60",
          )}
        >
          <MessageDisplay content={message.content} />
        </div>

        <button
          type="button"
          onClick={(event) => onOpenMenu(message, event)}
          aria-label="Message actions"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className={cn(
            "-my-1 inline-flex h-11 w-11 shrink-0 items-center justify-center self-center rounded-full border-4 border-transparent bg-clip-padding text-[var(--muted)] opacity-0 transition-[background-color,color,opacity] duration-[var(--t-ui)] ease-[var(--ease-out)] hover:bg-[var(--hover)] hover:text-[var(--text)] focus-visible:opacity-100 group-hover/msg:opacity-100 [@media(hover:none)]:opacity-100",
            menuOpen && "bg-[var(--hover)] text-[var(--text)] opacity-100",
          )}
        >
          <MoreHorizontal size={16} strokeWidth={1.5} />
        </button>
      </div>

      {failed ? (
        <p className="mt-1 flex items-center justify-end gap-2 text-xs text-[var(--negative)]">
          Not sent.
          <button type="button" onClick={() => onRetrySend(message)} className="text-link -my-3.5 text-xs text-[var(--negative)]">
            Retry
          </button>
        </p>
      ) : meta ? (
        <p className={cn("mt-1 text-xs text-[var(--muted)] tabular", mine ? "pr-1 text-right" : gutter ? "ml-10" : "pl-1")}>{meta}</p>
      ) : null}
    </div>
  );
}

/* ═══ Side column ═══════════════════════════════════════════════════════════ */

/**
 * Contact info and Members: a 320px column on the panel grey beside the thread on a wide
 * sheet, a 320px sheet over the thread on a tablet, and a full-screen sheet on a phone.
 * Focus moves to Close on open; Esc closes; the opener returns focus to its trigger.
 */
export function SidePanel({
  id,
  title,
  count,
  onClose,
  children,
}: {
  id: string;
  title: string;
  count?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <aside
      id={id}
      aria-labelledby={`${id}-title`}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
      className="absolute inset-0 z-20 flex min-h-0 animate-sheet-up flex-col bg-[var(--surface)] @min-[640px]/hub:left-auto @min-[640px]/hub:w-80 @min-[640px]/hub:animate-slide-in-right @min-[640px]/hub:shadow-[var(--elev-lg)] @min-[1100px]/hub:static @min-[1100px]/hub:z-auto @min-[1100px]/hub:shrink-0 @min-[1100px]/hub:shadow-none"
    >
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 pl-5 pr-2">
        <h2 id={`${id}-title`} className="text-h2 flex items-baseline gap-2">
          {title}
          {count != null ? <span className="text-sm font-normal text-[var(--muted)] tabular">{count}</span> : null}
        </h2>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={`Close ${title.toLowerCase()}`}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-4 border-transparent bg-clip-padding text-[var(--muted)] transition-[background-color,color,transform] duration-[var(--t-ui)] ease-[var(--ease-out)] hover:bg-[var(--hover)] hover:text-[var(--text)] active:scale-[0.985]"
        >
          <X size={16} strokeWidth={1.5} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">{children}</div>
    </aside>
  );
}

/** A titled group inside the side column; an empty group keeps its title and one sentence. */
export function SideSection({ title, count, empty, children }: { title: string; count?: number; empty: string; children?: React.ReactNode }) {
  const items = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
  return (
    <section className="mt-6">
      <h3 className="text-h3 mb-1 flex items-baseline gap-2">
        {title}
        {count != null ? <span className="text-xs font-normal text-[var(--muted)] tabular">{count}</span> : null}
      </h3>
      {items.length === 0 ? <p className="py-2 text-sm text-[var(--muted)]">{empty}</p> : <ul className="-mx-2">{children}</ul>}
    </section>
  );
}

/** A 48px link row in the side column. */
export function SideLink({ href, external, title, meta }: { href: string; external?: boolean; title: string; meta?: React.ReactNode }) {
  const classes =
    "flex h-12 items-center gap-3 rounded-[var(--radius-inner)] px-2 text-sm text-[var(--text)] transition-[background-color,transform] duration-[var(--t-ui)] ease-[var(--ease-out)] hover:bg-[var(--hover)] active:scale-[0.985]";
  const body = (
    <>
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {meta ? <span className="shrink-0 text-xs text-[var(--muted)] tabular">{meta}</span> : null}
    </>
  );
  return (
    <li>
      {external ? (
        <a href={href} target="_blank" rel="noreferrer noopener" className={classes}>
          {body}
        </a>
      ) : (
        <Link href={href} className={classes}>
          {body}
        </Link>
      )}
    </li>
  );
}

/* ═══ Floating menu ═════════════════════════════════════════════════════════ */

export interface MenuAnchor {
  x: number;
  y: number;
  trigger: HTMLElement | null;
}

export interface MenuItem {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
}

const MENU_WIDTH = 224;

/** Where a menu opens: at the pointer for a right-click, under the control for a click or a key. */
export function menuAnchor(event: React.MouseEvent<HTMLElement>, itemCount: number): MenuAnchor {
  const trigger = event.currentTarget;
  let x = event.clientX;
  let y = event.clientY;
  if (event.type !== "contextmenu" || (x === 0 && y === 0)) {
    const rect = trigger.getBoundingClientRect();
    x = rect.left;
    y = rect.bottom + 4;
  }
  const height = itemCount * 44 + 12;
  return {
    x: Math.max(8, Math.min(x, window.innerWidth - MENU_WIDTH - 8)),
    y: Math.max(8, Math.min(y, window.innerHeight - height - 8)),
    trigger: trigger.matches("button, a, [tabindex]") ? trigger : null,
  };
}

/** A floating menu: focus starts on the first item, arrows move, Esc closes and returns focus. */
export function FloatingMenu({ anchor, items, label, onClose }: { anchor: MenuAnchor; items: MenuItem[]; label: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const node = ref.current;
    node?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const close = () => onCloseRef.current();
    const onPointer = (event: PointerEvent) => {
      if (node && !node.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        anchor.trigger?.focus();
        close();
        return;
      }
      if (event.key === "Tab") {
        close();
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const list = Array.from(node?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
        const index = list.indexOf(document.activeElement as HTMLElement);
        const next = event.key === "ArrowDown" ? (index + 1) % list.length : (index - 1 + list.length) % list.length;
        list[next]?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", close);
    };
  }, [anchor]);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      style={{ top: anchor.y, left: anchor.x, width: MENU_WIDTH }}
      className="fixed z-50 animate-scale-in rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--overlay)] py-1.5 shadow-[var(--elev-lg)]"
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          onClick={() => {
            // Hand focus back first, so a dialog this opens returns focus to the right place
            anchor.trigger?.focus();
            onCloseRef.current();
            item.onSelect();
          }}
          className={cn(
            "flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm transition-colors duration-[var(--t-ui)] hover:bg-[var(--hover)] focus-visible:bg-[var(--hover)]",
            item.danger ? "text-[var(--negative)]" : "text-[var(--text)]",
          )}
          // Keep the focus ring inside the menu's edge
          style={{ outlineOffset: -2 }}
        >
          <item.icon size={16} strokeWidth={1.5} aria-hidden="true" className={item.danger ? undefined : "text-[var(--muted)]"} />
          {item.label}
        </button>
      ))}
    </div>
  );
}
