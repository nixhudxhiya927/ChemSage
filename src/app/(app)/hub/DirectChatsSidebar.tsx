"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Search, Star, StarOff, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/Avatar";
import { Button, buttonClasses } from "@/components/ui/Button";
import { EmptyState, ErrorBlock } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Input";
import { Missing, SampleNotice, Segmented } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { useNewIntent } from "@/lib/intent";
import { createClientComponentClient, isDemoMode } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { clockTime, cn, formatBadge, timeShort } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { deleteChatDescription, useHub, type ChatEntry } from "./HubContext";
import { Bar, FloatingMenu, menuAnchor, plainPreview, type MenuAnchor } from "./ThreadParts";

const supabase = createClientComponentClient();

type ListTab = "chats" | "people";

const rowClasses =
  "relative flex h-18 items-center gap-3 rounded-[var(--radius-inner)] px-3 transition-[background-color,transform] duration-[var(--t-ui)] ease-[var(--ease-out)] active:scale-[0.985]";

/**
 * The list column: its own toolbar (the h1, New message, search, Chats and People), then
 * two-line 72px rows by recency with unread counts, and the sample notice at its foot.
 */
export default function DirectChatsSidebar({ threadOpen }: { threadOpen: boolean }) {
  const { profile } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const { compact, chats, loading, error, loadedAt, onlineUsers, reload, markRead, setFavorite, deleteChat, countMessages } = useHub();

  const [tab, setTab] = useState<ListTab>("chats");
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [people, setPeople] = useState<Profile[] | null>(null);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const [peopleKey, setPeopleKey] = useState(0);
  const [menu, setMenu] = useState<{ anchor: MenuAnchor; chat: ChatEntry } | null>(null);
  const [confirm, setConfirm] = useState<{ chat: ChatEntry; count: number } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Relative times ("8 min") stay true while the list is open
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((tick) => tick + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  /* New message: the People list, with the search ready for a name */
  const openPeople = useCallback(() => {
    setTab("people");
    requestAnimationFrame(() => searchRef.current?.focus());
  }, []);
  useNewIntent(openPeople);

  // Arriving at /hub?new=1 from an open chat keeps this layout mounted, so read the flag on the way in
  useEffect(() => {
    if (pathname !== "/hub") return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has("new")) return;
    params.delete("new");
    const query = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    const frame = requestAnimationFrame(openPeople);
    return () => cancelAnimationFrame(frame);
  }, [pathname, openPeople]);

  /* People: loaded the first time the tab opens */
  useEffect(() => {
    if (tab !== "people" || people !== null || !profile?.id) return;
    let alive = true;
    const load = async () => {
      const { data, error: loadError } = await supabase.from("profiles").select("*").neq("id", profile.id).order("name", { ascending: true });
      if (!alive) return;
      if (loadError) {
        setPeopleError(loadError.message);
        return;
      }
      setPeopleError(null);
      setPeople(((data as Profile[] | null) ?? []).filter((user) => user.status === "active"));
    };
    void load();
    return () => {
      alive = false;
    };
  }, [tab, people, profile?.id, peopleKey]);

  /* Back on a phone returns to the same place in the list */
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollTopRef = useRef(0);
  useLayoutEffect(() => {
    if (threadOpen) return;
    const node = scrollRef.current;
    if (node && scrollTopRef.current) node.scrollTop = scrollTopRef.current;
  }, [threadOpen]);

  const query = search.trim().toLowerCase();
  const visibleChats = useMemo(
    () => (query ? chats.filter((chat) => chat.name.toLowerCase().includes(query) || chat.otherUser?.roll_no?.toLowerCase().includes(query)) : chats),
    [chats, query],
  );
  const visiblePeople = useMemo(
    () => (people ?? []).filter((user) => !query || user.name.toLowerCase().includes(query) || user.roll_no?.toLowerCase().includes(query)),
    [people, query],
  );
  const directCount = chats.filter((chat) => chat.kind === "dm").length;

  const askDelete = async (chat: ChatEntry) => {
    const count = await countMessages(chat.roomId);
    setConfirm({ chat, count });
  };

  const confirmDelete = async () => {
    if (!confirm) return;
    setDeleting(true);
    const failure = await deleteChat(confirm.chat.roomId);
    setDeleting(false);
    if (failure) {
      toast.error(`Couldn't delete the chat with ${confirm.chat.name}.`);
      return;
    }
    toast(`Deleted chat with ${confirm.chat.name}.`);
    if (pathname === confirm.chat.href) router.push("/hub");
    setConfirm(null);
  };

  const Title = compact && threadOpen ? "h2" : "h1";
  const myId = profile?.id ?? "";

  return (
    <section
      aria-label="Chat list"
      className={cn(
        "min-h-0 w-full shrink-0 flex-col bg-[var(--ground)] @min-[640px]/hub:w-80 @min-[900px]/hub:w-96",
        threadOpen ? "hidden @min-[640px]/hub:flex" : "flex",
      )}
    >
      {/* Toolbar */}
      <div className="shrink-0 px-4 pb-1 pt-5">
        <div className="flex items-center justify-between gap-3">
          <Title className="text-h1 truncate">Direct Chats</Title>
          <Button variant="primary" onClick={openPeople}>
            New message
          </Button>
        </div>
        <div className="relative mt-3">
          <Search size={16} strokeWidth={1.5} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
          <Input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && search) setSearch("");
            }}
            placeholder={tab === "chats" ? "Search chats" : "Search people"}
            aria-label={tab === "chats" ? "Search chats" : "Search people"}
            className="pl-10"
          />
        </div>
        <Segmented
          className="mt-2"
          label="Show"
          value={tab}
          onChange={setTab}
          options={[
            { value: "chats", label: "Chats" },
            { value: "people", label: "People" },
          ]}
        />
      </div>

      {/* Rows */}
      <div
        ref={scrollRef}
        onScroll={(event) => {
          scrollTopRef.current = event.currentTarget.scrollTop;
        }}
        className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-2"
      >
        {tab === "chats" ? (
          <>
            {error ? <ErrorBlock what="chats" lastUpdated={loadedAt ? clockTime(loadedAt) : undefined} onRetry={reload} className="px-2 pb-2" /> : null}

            {loading && chats.length === 0 && !error ? (
              <RowSkeletons count={6} label="Loading chats" />
            ) : (
              <ul className="flex flex-col gap-0.5">
                {visibleChats.map((chat) => (
                  <ChatRow
                    key={chat.roomId}
                    chat={chat}
                    myId={myId}
                    selected={pathname === chat.href}
                    online={chat.otherUser ? onlineUsers.has(chat.otherUser.id) : false}
                    onOpen={() => markRead(chat.roomId, false)}
                    onContextMenu={
                      chat.kind === "dm"
                        ? (event) => {
                            event.preventDefault();
                            setMenu({ anchor: menuAnchor(event, 2), chat });
                          }
                        : undefined
                    }
                  />
                ))}
              </ul>
            )}

            {!loading && query && visibleChats.length === 0 ? (
              <EmptyState
                className="mx-2 mt-2"
                title={`No chats match "${search.trim()}".`}
                action={
                  <Button variant="secondary" size="sm" onClick={() => setTab("people")}>
                    Search people
                  </Button>
                }
              />
            ) : null}

            {!loading && !error && !query && directCount === 0 ? (
              <EmptyState
                className="mx-2 mt-2"
                title="No direct chats yet."
                action={
                  <Button variant="secondary" size="sm" onClick={openPeople}>
                    Find a classmate
                  </Button>
                }
              />
            ) : null}
          </>
        ) : peopleError ? (
          <ErrorBlock
            what="people"
            onRetry={() => {
              setPeopleError(null);
              setPeopleKey((key) => key + 1);
            }}
            className="px-2"
          />
        ) : people === null ? (
          <RowSkeletons count={5} label="Loading people" />
        ) : visiblePeople.length === 0 ? (
          <EmptyState
            className="mx-2 mt-2"
            title={query ? `No one matches "${search.trim()}".` : "No classmates have joined yet."}
            action={
              query ? (
                <Button variant="secondary" size="sm" onClick={() => setSearch("")}>
                  Clear search
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="flex flex-col gap-0.5" aria-label="People">
            {visiblePeople.map((user) => (
              <PersonRow key={user.id} user={user} selected={pathname === `/hub/${user.id}`} online={onlineUsers.has(user.id)} />
            ))}
          </ul>
        )}
      </div>

      {isDemoMode ? (
        <div className="shrink-0 px-4 pb-4 pt-1">
          <SampleNotice />
        </div>
      ) : null}

      {menu ? (
        <FloatingMenu
          anchor={menu.anchor}
          label={`${menu.chat.name}, chat actions`}
          onClose={() => setMenu(null)}
          items={[
            menu.chat.isFavorite
              ? { label: "Remove from favourites", icon: StarOff, onSelect: () => void setFavorite(menu.chat.roomId, false) }
              : { label: "Add to favourites", icon: Star, onSelect: () => void setFavorite(menu.chat.roomId, true) },
            { label: "Delete chat", icon: Trash2, danger: true, onSelect: () => void askDelete(menu.chat) },
          ]}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => (deleting ? undefined : setConfirm(null))}
        onConfirm={() => void confirmDelete()}
        title={confirm ? `Delete chat with ${confirm.chat.name}?` : ""}
        description={confirm ? deleteChatDescription(confirm.count) : ""}
        confirmLabel="Delete chat"
        loading={deleting}
      />
    </section>
  );
}

/* ═══ Rows ══════════════════════════════════════════════════════════════════ */

function ChatRow({
  chat,
  myId,
  selected,
  online,
  onOpen,
  onContextMenu,
}: {
  chat: ChatEntry;
  myId: string;
  selected: boolean;
  online: boolean;
  onOpen: () => void;
  onContextMenu?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const unread = chat.unreadCount > 0 && !selected;
  const last = chat.lastMessage;
  const who = last ? (last.sender_id === myId ? "You: " : last.senderName ? `${last.senderName}: ` : "") : "";
  const preview = last ? `${who}${plainPreview(last.content)}` : chat.kind === "global" ? "Department-wide channel" : "No messages yet";

  return (
    <li>
      <Link
        href={chat.href}
        onClick={onOpen}
        onContextMenu={onContextMenu}
        aria-current={selected ? "page" : undefined}
        className={cn(rowClasses, selected ? "bg-[var(--active)]" : "hover:bg-[var(--surface)]")}
      >
        {selected ? <span aria-hidden="true" className="absolute inset-y-3 left-0 w-0.5 rounded-full bg-[var(--accent)]" /> : null}
        <Avatar name={chat.name} src={chat.avatarUrl} size={48} online={online} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className={cn("min-w-0 flex-1 truncate text-sm text-[var(--text)]", unread ? "font-semibold" : "font-normal")}>{chat.name}</span>
            {chat.isFavorite ? (
              <>
                <Star size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
                <span className="sr-only">Favourite</span>
              </>
            ) : null}
            {last ? (
              <time dateTime={last.created_at} className="shrink-0 text-xs text-[var(--muted)] tabular">
                {timeShort(last.created_at)}
              </time>
            ) : null}
          </span>
          <span className="mt-0.5 flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm text-[var(--muted)]">{preview}</span>
            {unread ? (
              <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] px-1.5 text-xs text-[var(--primary-ink)] tabular">
                <span aria-hidden="true">{chat.unreadCount}</span>
                <span className="sr-only">{chat.unreadCount} unread</span>
              </span>
            ) : null}
          </span>
        </span>
      </Link>
    </li>
  );
}

function PersonRow({ user, selected, online }: { user: Profile; selected: boolean; online: boolean }) {
  const detail = [user.roll_no, formatBadge(user.programme, user.batch_year)].filter(Boolean).join(", ");
  return (
    <li>
      <Link
        href={`/hub/${user.id}`}
        aria-current={selected ? "page" : undefined}
        className={cn("group", rowClasses, selected ? "bg-[var(--active)]" : "hover:bg-[var(--surface)]")}
      >
        {selected ? <span aria-hidden="true" className="absolute inset-y-3 left-0 w-0.5 rounded-full bg-[var(--accent)]" /> : null}
        <Avatar name={user.name} src={user.avatar_url} size={48} online={online} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-[var(--text)]">{user.name}</span>
          <span className="block truncate text-sm text-[var(--muted)]">{detail || <Missing label="No roll number" />}</span>
        </span>
        <span className={buttonClasses({ variant: "secondary", size: "sm", className: "group-hover:shadow-[inset_0_0_0_1px_var(--control-strong)]" })}>Message</span>
      </Link>
    </li>
  );
}

function RowSkeletons({ count, label }: { count: number; label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-0.5">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex h-18 items-center gap-3 px-3">
          <Bar className="h-12 w-12 rounded-full" />
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="flex items-center justify-between gap-3">
              <Bar className="h-4 w-36 rounded-[var(--radius-bar)]" />
              <Bar className="h-3 w-10 rounded-[var(--radius-bar)]" />
            </span>
            <Bar className="h-4 w-52 max-w-full rounded-[var(--radius-bar)]" />
          </span>
        </div>
      ))}
    </div>
  );
}
