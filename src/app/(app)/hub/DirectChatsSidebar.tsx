"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Hash, MessageSquare, Search, Star, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { createClientComponentClient } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";
import { cn } from "@/lib/utils";
import type { Profile } from "@/lib/types";

const supabase = createClientComponentClient();

interface DMChat {
  roomId: string;
  otherUser: Profile;
  lastMessage: { content: string; created_at: string; sender_id: string } | null;
  lastReadAt: string | null;
  isFavorite: boolean;
  unreadCount: number;
}

/** "14:05" for today, "Tue" within a week, otherwise "3 Nov". */
function shortStamp(iso: string) {
  const date = new Date(iso);
  const age = Date.now() - date.getTime();
  if (date.toDateString() === new Date().toDateString()) return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (age < 6 * 86_400_000) return date.toLocaleDateString(undefined, { weekday: "short" });
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Chat previews show text, not raw Markdown image syntax. */
function previewOf(content: string) {
  return content.startsWith("![") ? "Sent an image" : content;
}

export default function DirectChatsSidebar({ className }: { className?: string }) {
  const { profile } = useAuth();
  const pathname = usePathname();
  const [chats, setChats] = useState<DMChat[]>([]);
  const [reloadTrigger, setReloadTrigger] = useState(0);
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"chats" | "people">("chats");
  const [allUsers, setAllUsers] = useState<Profile[] | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; roomId: string } | null>(null);
  // Read by the realtime handler; a ref so changing conversation does not tear down the subscriptions
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const handleClickOutside = () => setContextMenu(null);
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, []);

  const handleClearChat = async (roomId: string) => {
    setContextMenu(null);
    if (!window.confirm("Delete this conversation for both of you? Every message in it is removed and this can't be undone.")) return;

    // Deleting the room cascades to its messages and memberships
    const { error } = await supabase.from("rooms").delete().eq("id", roomId);
    if (!error) {
      setChats((current) => current.filter((c) => c.roomId !== roomId));
    }
  };

  useEffect(() => {
    if (activeTab === "people" && allUsers === null && profile?.id) {
      const loadUsers = async () => {
        const { data } = await supabase.from("profiles").select("*").neq("id", profile.id).order("name", { ascending: true });
        setAllUsers(((data as Profile[] | null) ?? []).filter((user) => user.status === "active"));
      };
      void loadUsers();
    }
  }, [activeTab, allUsers, profile?.id]);

  useEffect(() => {
    if (!profile?.id) return;
    let mounted = true;

    const load = async () => {
      // 1. My memberships
      const { data: myMemberships } = await supabase
        .from("room_members")
        .select("room_id, last_read_at, is_favorite")
        .eq("user_id", profile.id);

      const myRooms = Array.isArray(myMemberships) ? myMemberships : [];
      // A direct-message room's id is the two member ids joined together, so it always contains mine.
      // (Circle ids are slugs and may contain hyphens too, so a hyphen alone proves nothing.)
      const privateRoomIds = myRooms.filter((m) => m.room_id.includes(profile.id)).map((m) => m.room_id);

      if (privateRoomIds.length === 0) {
        if (mounted) {
          setChats([]);
          setLoading(false);
        }
        return;
      }

      // 2. The other person in each room
      const { data: otherMembersData } = await supabase
        .from("room_members")
        .select("room_id, user_id, profiles(id, name, roll_no, programme, batch_year)")
        .in("room_id", privateRoomIds)
        .neq("user_id", profile.id);

      const otherMembers = Array.isArray(otherMembersData) ? otherMembersData : [];

      // 3. Latest messages per room (50 is enough to count unread)
      const messagesResults = await Promise.all(
        privateRoomIds.map((roomId) =>
          supabase
            .from("messages")
            .select("room_id, content, created_at, sender_id")
            .eq("room_id", roomId)
            .order("created_at", { ascending: false })
            .limit(50),
        ),
      );
      const messages = messagesResults.flatMap((res) => res.data || []);

      const builtChats: DMChat[] = [];
      for (const myMem of myRooms) {
        if (!privateRoomIds.includes(myMem.room_id)) continue;

        const otherMem = otherMembers.find((o) => o.room_id === myMem.room_id);
        if (!otherMem || !otherMem.profiles) continue;

        const roomMsgs = messages.filter((m) => m.room_id === myMem.room_id);
        const lastMsg = roomMsgs.length > 0 ? roomMsgs[0] : null;

        const otherMsgs = roomMsgs.filter((m) => m.sender_id !== profile.id);
        const unreadCount = myMem.last_read_at
          ? otherMsgs.filter((m) => new Date(m.created_at) > new Date(myMem.last_read_at!)).length
          : otherMsgs.length;

        builtChats.push({
          roomId: myMem.room_id,
          otherUser: otherMem.profiles as unknown as Profile,
          lastMessage: lastMsg,
          lastReadAt: myMem.last_read_at || null,
          isFavorite: myMem.is_favorite || false,
          unreadCount,
        });
      }

      builtChats.sort((a, b) => {
        const dateA = a.lastMessage?.created_at ? new Date(a.lastMessage.created_at).getTime() : 0;
        const dateB = b.lastMessage?.created_at ? new Date(b.lastMessage.created_at).getTime() : 0;
        return dateB - dateA;
      });

      if (mounted) {
        setChats(builtChats);
        setLoading(false);
      }
    };

    void load();

    // Presence
    const presence = supabase.channel("hub-presence");
    presence
      .on("presence", { event: "sync" }, () => {
        const state = presence.presenceState();
        const online = new Set<string>();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        Object.values(state).flat().forEach((p: any) => online.add(p.id));
        setOnlineUsers(online);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await presence.track({ id: profile.id });
        }
      });

    // Keep previews and unread counts current as messages arrive
    const messagesChannel = supabase
      .channel("hub-messages")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const newMsg = payload.new as any;

        setChats((current) => {
          const chatIdx = current.findIndex((c) => c.roomId === newMsg.room_id);
          if (chatIdx === -1) {
            // A message in a direct room we don't list yet: reload to pick it up
            if (newMsg.room_id.includes(profile.id)) {
              setTimeout(() => setReloadTrigger((prev) => prev + 1), 0);
            }
            return current;
          }

          const newChats = [...current];
          const chat = { ...newChats[chatIdx] };
          chat.lastMessage = { content: newMsg.content, created_at: newMsg.created_at, sender_id: newMsg.sender_id };

          // Count as unread only if it is theirs and that conversation isn't open
          if (newMsg.sender_id !== profile.id && !pathnameRef.current.includes(chat.otherUser.id)) {
            chat.unreadCount += 1;
          }

          newChats.splice(chatIdx, 1);
          newChats.unshift(chat);
          return newChats;
        });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, (payload) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const updatedMsg = payload.new as any;
        setChats((current) => {
          const chatIdx = current.findIndex((c) => c.roomId === updatedMsg.room_id);
          if (chatIdx === -1) return current;

          const chat = { ...current[chatIdx] };
          // Only the preview of the latest message can change
          if (chat.lastMessage && chat.lastMessage.created_at === updatedMsg.created_at) {
            chat.lastMessage = { content: updatedMsg.content, created_at: updatedMsg.created_at, sender_id: updatedMsg.sender_id };
            const newChats = [...current];
            newChats[chatIdx] = chat;
            return newChats;
          }
          return current;
        });
      })
      .subscribe();

    // New memberships, e.g. after opening someone from the People tab
    const membersChannel = supabase
      .channel("hub-members")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "room_members", filter: `user_id=eq.${profile.id}` }, () => {
        setReloadTrigger((prev) => prev + 1);
      })
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(presence);
      supabase.removeChannel(messagesChannel);
      supabase.removeChannel(membersChannel);
    };
  }, [profile?.id, reloadTrigger]);

  // Opening a conversation clears its unread badge
  const markOpened = (roomId: string) =>
    setChats((current) => current.map((chat) => (chat.roomId === roomId && chat.unreadCount ? { ...chat, unreadCount: 0 } : chat)));

  const toggleFavorite = async (e: React.MouseEvent, chat: DMChat) => {
    e.preventDefault();
    e.stopPropagation();

    const newVal = !chat.isFavorite;
    setChats((current) => current.map((c) => (c.roomId === chat.roomId ? { ...c, isFavorite: newVal } : c)));

    await supabase.from("room_members").update({ is_favorite: newVal }).eq("room_id", chat.roomId).eq("user_id", profile?.id);
  };

  const query = search.trim().toLowerCase();
  const filteredChats = useMemo(() => {
    if (!query) return chats;
    return chats.filter((c) => c.otherUser.name.toLowerCase().includes(query) || c.otherUser.roll_no.toLowerCase().includes(query));
  }, [chats, query]);

  const filteredUsers = useMemo(
    () => (allUsers ?? []).filter((u) => !query || u.name.toLowerCase().includes(query) || u.roll_no?.toLowerCase().includes(query)),
    [allUsers, query],
  );

  const favorites = filteredChats.filter((c) => c.isFavorite);
  const recents = filteredChats.filter((c) => !c.isFavorite);
  const globalActive = pathname.startsWith("/hub/global");

  const chatItem = (chat: DMChat) => (
    <ChatItem
      key={chat.roomId}
      chat={chat}
      isActive={pathname.includes(chat.otherUser.id)}
      isOnline={onlineUsers.has(chat.otherUser.id)}
      onToggleFavorite={toggleFavorite}
      onOpen={() => markOpened(chat.roomId)}
      onContextMenu={(e) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, roomId: chat.roomId });
      }}
    />
  );

  return (
    <nav aria-label="Conversations" className={cn("w-full shrink-0 flex-col border-r border-[var(--border-default)] bg-[var(--bg-raised)] md:w-80", className)}>
      {/* Search + tabs */}
      <div className="flex shrink-0 flex-col gap-3 border-b border-[var(--border-default)] p-3">
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--fg-faint)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={activeTab === "chats" ? "Search chats" : "Search by name or roll number"}
            aria-label="Search"
            className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-base)] pl-9 pr-3 text-[0.8125rem] text-[var(--fg-default)] outline-none transition-colors placeholder:text-[var(--fg-faint)] focus:border-[var(--accent)]"
          />
        </div>

        <div role="tablist" className="grid grid-cols-2 gap-1 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-1">
          {(["chats", "people"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={cn(
                "rounded-[var(--radius-sm)] py-1.5 text-xs font-semibold capitalize transition-colors",
                activeTab === tab ? "bg-[var(--bg-raised)] text-[var(--fg-default)] shadow-[var(--elev-sm)]" : "text-[var(--fg-muted)] hover:text-[var(--fg-default)]",
              )}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {activeTab === "chats" ? (
          <>
            <Link
              href="/hub/global"
              aria-current={globalActive ? "page" : undefined}
              className={cn("flex items-center gap-3 rounded-[var(--radius-md)] px-2.5 py-2.5 transition-colors", globalActive ? "bg-[var(--bg-subtle)]" : "hover:bg-[var(--tint-2)]")}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--mod-hub)]/12 text-[var(--mod-hub)]">
                <Hash size={18} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-[var(--fg-default)]">Global Hub</span>
                <span className="block truncate text-xs text-[var(--fg-muted)]">Department-wide channel</span>
              </span>
            </Link>

            {favorites.length > 0 && (
              <section className="mt-4">
                <h3 className="text-overline mb-1.5 flex items-center gap-1.5 px-2.5 text-[0.625rem] text-[var(--fg-faint)]">
                  <Star size={11} /> Favourites
                </h3>
                <div className="space-y-0.5">{favorites.map(chatItem)}</div>
              </section>
            )}

            <section className="mt-4">
              <h3 className="text-overline mb-1.5 px-2.5 text-[0.625rem] text-[var(--fg-faint)]">Direct messages</h3>
              {loading ? (
                <div className="space-y-2 px-2.5 py-1" aria-label="Loading chats">
                  {[0, 1, 2].map((n) => (
                    <div key={n} className="flex animate-skeleton items-center gap-3">
                      <span className="h-10 w-10 rounded-full bg-[var(--bg-subtle)]" />
                      <span className="h-3 flex-1 rounded bg-[var(--bg-subtle)]" />
                    </div>
                  ))}
                </div>
              ) : filteredChats.length === 0 ? (
                <div className="px-3 py-8 text-center">
                  <MessageSquare size={20} className="mx-auto mb-2 text-[var(--fg-faint)]" />
                  <p className="text-[0.8125rem] font-medium text-[var(--fg-muted)]">{query ? "No chats match your search." : "No conversations yet."}</p>
                  {!query && (
                    <button type="button" onClick={() => setActiveTab("people")} className="mt-2 text-xs font-semibold text-[var(--accent)] hover:underline">
                      Find a classmate
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-0.5">{recents.map(chatItem)}</div>
              )}
            </section>
          </>
        ) : (
          <section>
            <h3 className="text-overline mb-1.5 px-2.5 pt-1 text-[0.625rem] text-[var(--fg-faint)]">Classmates</h3>
            {allUsers === null ? (
              <p className="px-3 py-6 text-center text-xs text-[var(--fg-muted)]">Loading directory…</p>
            ) : filteredUsers.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-[var(--fg-muted)]">Nobody matches “{search}”.</p>
            ) : (
              <div className="space-y-0.5">
                {filteredUsers.map((user) => (
                  <Link key={user.id} href={`/hub/${user.id}`} className="flex items-center gap-3 rounded-[var(--radius-md)] px-2.5 py-2 transition-colors hover:bg-[var(--tint-2)]">
                    <Avatar name={user.name} src={user.avatar_url} size={38} online={onlineUsers.has(user.id)} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-[var(--fg-default)]">{user.name}</span>
                      <span className="block truncate text-xs text-[var(--fg-muted)]">
                        <span className="text-mono text-[0.6875rem]">{user.roll_no}</span> · {user.programme}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {contextMenu && (
        <div
          role="menu"
          className="fixed z-50 min-w-[190px] animate-scale-in rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-overlay)] p-1 shadow-[var(--elev-lg)]"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handleClearChat(contextMenu.roomId)}
            className="flex w-full items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-[0.8125rem] font-medium text-[var(--error)] transition-colors hover:bg-[var(--error-muted)]"
          >
            <Trash2 size={14} />
            Delete conversation
          </button>
        </div>
      )}
    </nav>
  );
}

function ChatItem({
  chat, isActive, isOnline, onToggleFavorite, onOpen, onContextMenu,
}: {
  chat: DMChat;
  isActive: boolean;
  isOnline: boolean;
  onToggleFavorite: (e: React.MouseEvent, chat: DMChat) => void;
  onOpen: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}) {
  const unread = chat.unreadCount > 0 && !isActive;

  return (
    <Link
      href={`/hub/${chat.otherUser.id}`}
      onClick={onOpen}
      onContextMenu={onContextMenu}
      aria-current={isActive ? "page" : undefined}
      className={cn("group relative flex items-center gap-3 rounded-[var(--radius-md)] px-2.5 py-2.5 transition-colors", isActive ? "bg-[var(--bg-subtle)]" : "hover:bg-[var(--tint-2)]")}
    >
      <Avatar name={chat.otherUser.name} src={chat.otherUser.avatar_url} size={40} online={isOnline} />

      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={cn("truncate text-sm text-[var(--fg-default)]", unread ? "font-bold" : "font-semibold")}>{chat.otherUser.name}</span>
          {chat.lastMessage && (
            <span className={cn("shrink-0 text-[0.6875rem] tabular", unread ? "font-semibold text-[var(--fg-default)]" : "text-[var(--fg-faint)]")}>
              {shortStamp(chat.lastMessage.created_at)}
            </span>
          )}
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-2">
          <span className={cn("truncate text-xs", unread ? "font-medium text-[var(--fg-default)]" : "text-[var(--fg-muted)]")}>
            {chat.lastMessage ? previewOf(chat.lastMessage.content) : "No messages yet"}
          </span>
          {unread ? (
            <span className="tabular flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-[var(--highlight)] px-1.5 text-[0.625rem] font-bold text-[var(--highlight-fg)]">
              {chat.unreadCount}
            </span>
          ) : (
            <button
              type="button"
              onClick={(e) => onToggleFavorite(e, chat)}
              aria-label={chat.isFavorite ? "Remove from favourites" : "Add to favourites"}
              aria-pressed={chat.isFavorite}
              className={cn(
                "shrink-0 rounded p-0.5 transition-opacity",
                chat.isFavorite ? "text-[var(--warning)]" : "text-[var(--fg-faint)] opacity-0 hover:text-[var(--warning)] focus-visible:opacity-100 group-hover:opacity-100",
              )}
            >
              <Star size={13} className={chat.isFavorite ? "fill-current" : ""} />
            </button>
          )}
        </span>
      </span>
    </Link>
  );
}
