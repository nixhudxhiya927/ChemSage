"use client";

/**
 * The chat list's data, shared by the list column and the open conversation: every direct
 * room plus the Global Hub with its last line and unread count, presence, and the actions a
 * conversation needs (mark read, favourite, delete). Lives in the /hub layout so it survives
 * moving between conversations and keeps its realtime subscriptions.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { createClientComponentClient } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { useAuth } from "@/providers/AuthProvider";

const supabase = createClientComponentClient();

export const GLOBAL_ROOM = "global";
export const GLOBAL_HREF = "/hub/global";

export interface ChatPreview {
  content: string;
  created_at: string;
  sender_id: string;
  /** First name of the sender, for Global Hub previews ("Meera: ...") */
  senderName?: string;
}

export interface ChatEntry {
  roomId: string;
  kind: "dm" | "global";
  href: string;
  name: string;
  avatarUrl?: string | null;
  otherUser: Profile | null;
  lastMessage: ChatPreview | null;
  lastReadAt: string | null;
  isFavorite: boolean;
  unreadCount: number;
}

interface HubValue {
  /** True when the hub shows one region at a time (sheet under 640px) */
  compact: boolean;
  chats: ChatEntry[];
  loading: boolean;
  error: string | null;
  /** When the list last loaded, for "Last updated 10:30" */
  loadedAt: string | null;
  onlineUsers: Set<string>;
  reload: () => void;
  /** Clears the unread count; `persist` also stamps last_read_at in the database */
  markRead: (roomId: string, persist?: boolean) => void;
  setFavorite: (roomId: string, value: boolean) => Promise<void>;
  /** Deletes the room for both people (messages and memberships cascade) */
  deleteChat: (roomId: string) => Promise<string | null>;
  countMessages: (roomId: string) => Promise<number>;
}

const HubContext = createContext<HubValue | null>(null);

export function useHub() {
  const value = useContext(HubContext);
  if (!value) throw new Error("useHub must be used inside the /hub layout");
  return value;
}

const stamp = (iso?: string | null) => (iso ? new Date(iso).getTime() : 0);

/** Favourites first, then the most recent conversation. */
export function sortChats(list: ChatEntry[]) {
  return [...list].sort(
    (a, b) => Number(b.isFavorite) - Number(a.isFavorite) || stamp(b.lastMessage?.created_at) - stamp(a.lastMessage?.created_at),
  );
}

const firstName = (name?: string | null) => (name || "").trim().split(/\s+/)[0] || "";

/** The consequence line of the Delete chat confirm, from the real message count. */
export function deleteChatDescription(count: number) {
  if (count === 0) return "This chat has no messages. It will be removed for both of you.";
  if (count === 1) return "The 1 message in this chat will be deleted.";
  return `The ${count} messages in this chat will be deleted.`;
}

export function HubProvider({ compact, children }: { compact: boolean; children: React.ReactNode }) {
  const { profile } = useAuth();
  const pathname = usePathname();
  const [chats, setChats] = useState<ChatEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());

  // Read by the realtime handler; a ref so changing conversation does not tear down the subscriptions
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const myId = profile?.id;

  useEffect(() => {
    if (!myId) return;
    let mounted = true;

    const load = async () => {
      // 1. My memberships
      const { data: myMemberships, error: membershipError } = await supabase
        .from("room_members")
        .select("room_id, last_read_at, is_favorite")
        .eq("user_id", myId);

      if (membershipError) {
        if (mounted) {
          setError(membershipError.message);
          setLoading(false);
        }
        return;
      }

      const myRooms = (Array.isArray(myMemberships) ? myMemberships : []) as Array<{ room_id: string; last_read_at: string | null; is_favorite: boolean | null }>;
      // A direct-message room's id is the two member ids joined together, so it always contains mine.
      // (Circle ids are slugs and may contain hyphens too, so a hyphen alone proves nothing.)
      const privateRoomIds = myRooms.filter((m) => m.room_id.includes(myId)).map((m) => m.room_id);
      const globalMembership = myRooms.find((m) => m.room_id === GLOBAL_ROOM);

      // 2. The other person in each room
      const { data: otherMembersData } = privateRoomIds.length
        ? await supabase
            .from("room_members")
            .select("room_id, user_id, profiles(id, name, roll_no, programme, batch_year, avatar_url, last_active)")
            .in("room_id", privateRoomIds)
            .neq("user_id", myId)
        : { data: [] };
      const otherMembers = (Array.isArray(otherMembersData) ? otherMembersData : []) as Array<{ room_id: string; profiles: unknown }>;

      // 3. Latest messages per room (50 is enough to count unread), the Global Hub included
      const roomIds = [GLOBAL_ROOM, ...privateRoomIds];
      const results = await Promise.all(
        roomIds.map((roomId) =>
          supabase.from("messages").select("room_id, content, created_at, sender_id").eq("room_id", roomId).order("created_at", { ascending: false }).limit(50),
        ),
      );
      const failed = results.find((result) => result.error);
      if (failed?.error) {
        if (mounted) {
          setError(failed.error.message);
          setLoading(false);
        }
        return;
      }
      const messages = results.flatMap((result) => (result.data || []) as Array<{ room_id: string; content: string; created_at: string; sender_id: string }>);

      const unreadSince = (roomId: string, lastReadAt: string | null) => {
        const since = stamp(lastReadAt);
        return messages.filter((m) => m.room_id === roomId && m.sender_id !== myId && stamp(m.created_at) > since).length;
      };

      const built: ChatEntry[] = [];
      for (const membership of myRooms) {
        if (!privateRoomIds.includes(membership.room_id)) continue;
        const other = otherMembers.find((o) => o.room_id === membership.room_id);
        if (!other || !other.profiles) continue;
        const otherUser = other.profiles as Profile;
        const last = messages.find((m) => m.room_id === membership.room_id) ?? null;
        built.push({
          roomId: membership.room_id,
          kind: "dm",
          href: `/hub/${otherUser.id}`,
          name: otherUser.name,
          avatarUrl: otherUser.avatar_url,
          otherUser,
          lastMessage: last,
          lastReadAt: membership.last_read_at || null,
          isFavorite: Boolean(membership.is_favorite),
          unreadCount: unreadSince(membership.room_id, membership.last_read_at || null),
        });
      }

      // The department channel is always listed. Unread counts only once it has been opened.
      const globalLast = messages.find((m) => m.room_id === GLOBAL_ROOM) ?? null;
      let globalPreview: ChatPreview | null = globalLast;
      if (globalLast && globalLast.sender_id !== myId) {
        const { data: sender } = await supabase.from("profiles").select("name").eq("id", globalLast.sender_id).maybeSingle();
        globalPreview = { ...globalLast, senderName: firstName((sender as { name?: string } | null)?.name) };
      }
      built.push({
        roomId: GLOBAL_ROOM,
        kind: "global",
        href: GLOBAL_HREF,
        name: "Global Hub",
        otherUser: null,
        lastMessage: globalPreview,
        lastReadAt: globalMembership?.last_read_at || null,
        isFavorite: Boolean(globalMembership?.is_favorite),
        unreadCount: globalMembership?.last_read_at ? unreadSince(GLOBAL_ROOM, globalMembership.last_read_at) : 0,
      });

      if (mounted) {
        // The open conversation is being read right now
        const open = pathnameRef.current;
        setChats(sortChats(built.map((chat) => (chat.href === open ? { ...chat, unreadCount: 0 } : chat))));
        setError(null);
        setLoadedAt(new Date().toISOString());
        setLoading(false);
      }
    };

    void load();

    // Presence: who has the app open
    const presence = supabase.channel("hub-presence");
    presence
      .on("presence", { event: "sync" }, () => {
        const state = presence.presenceState();
        const online = new Set<string>();
        Object.values(state)
          .flat()
          .forEach((entry) => {
            const id = (entry as { id?: string }).id;
            if (id) online.add(id);
          });
        setOnlineUsers(online);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") await presence.track({ id: myId });
      });

    // Keep previews and unread counts current as messages arrive
    const messagesChannel = supabase
      .channel("hub-messages")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, async (payload) => {
        const row = payload.new as { room_id: string; content: string; created_at: string; sender_id: string };
        let senderName: string | undefined;
        if (row.room_id === GLOBAL_ROOM && row.sender_id !== myId) {
          const { data: sender } = await supabase.from("profiles").select("name").eq("id", row.sender_id).maybeSingle();
          senderName = firstName((sender as { name?: string } | null)?.name);
        }

        setChats((current) => {
          const index = current.findIndex((chat) => chat.roomId === row.room_id);
          if (index === -1) {
            // A message in a direct room we don't list yet: reload to pick it up
            if (row.room_id.includes(myId)) setTimeout(() => setReloadKey((key) => key + 1), 0);
            return current;
          }
          const chat = { ...current[index] };
          chat.lastMessage = { content: row.content, created_at: row.created_at, sender_id: row.sender_id, senderName };
          // Count as unread only if it is theirs and that conversation isn't open. The Global Hub
          // counts only once it has been opened, as on load.
          const counts = chat.kind === "dm" || Boolean(chat.lastReadAt);
          if (counts && row.sender_id !== myId && pathnameRef.current !== chat.href) chat.unreadCount += 1;
          const next = [...current];
          next[index] = chat;
          return sortChats(next);
        });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, (payload) => {
        const row = payload.new as { room_id: string; content: string; created_at: string; sender_id: string };
        setChats((current) =>
          current.map((chat) =>
            // Only the preview of the latest message can change
            chat.roomId === row.room_id && chat.lastMessage?.created_at === row.created_at
              ? { ...chat, lastMessage: { ...chat.lastMessage, content: row.content } }
              : chat,
          ),
        );
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "rooms" }, (payload) => {
        const deletedId = (payload.old as { id?: string } | null)?.id;
        if (deletedId) setChats((current) => current.filter((chat) => chat.roomId !== deletedId));
      })
      .subscribe();

    // New memberships, e.g. after opening someone from the People list
    const membersChannel = supabase
      .channel("hub-members")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "room_members", filter: `user_id=eq.${myId}` }, () => {
        setReloadKey((key) => key + 1);
      })
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(presence);
      supabase.removeChannel(messagesChannel);
      supabase.removeChannel(membersChannel);
    };
  }, [myId, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  const markRead = useCallback(
    (roomId: string, persist = true) => {
      const now = new Date().toISOString();
      setChats((current) =>
        current.map((chat) =>
          chat.roomId === roomId && (chat.unreadCount || persist) ? { ...chat, unreadCount: 0, lastReadAt: persist ? now : chat.lastReadAt } : chat,
        ),
      );
      if (persist && myId) {
        void supabase
          .from("room_members")
          .update({ last_read_at: now })
          .eq("room_id", roomId)
          .eq("user_id", myId)
          .then(() => {
            // Lets shell counts (drawer, tab bar) refresh without waiting for their next poll
            window.dispatchEvent(new CustomEvent("chemsage:chat-read", { detail: roomId }));
          });
      }
    },
    [myId],
  );

  const setFavorite = useCallback(
    async (roomId: string, value: boolean) => {
      setChats((current) => sortChats(current.map((chat) => (chat.roomId === roomId ? { ...chat, isFavorite: value } : chat))));
      if (!myId) return;
      const { error: updateError } = await supabase.from("room_members").update({ is_favorite: value }).eq("room_id", roomId).eq("user_id", myId);
      if (updateError) {
        setChats((current) => sortChats(current.map((chat) => (chat.roomId === roomId ? { ...chat, isFavorite: !value } : chat))));
      }
    },
    [myId],
  );

  const deleteChat = useCallback(async (roomId: string) => {
    // Deleting the room cascades to its messages and memberships
    const { error: deleteError } = await supabase.from("rooms").delete().eq("id", roomId);
    if (deleteError) return deleteError.message;
    setChats((current) => current.filter((chat) => chat.roomId !== roomId));
    return null;
  }, []);

  const countMessages = useCallback(async (roomId: string) => {
    const { count } = await supabase.from("messages").select("id", { count: "exact", head: true }).eq("room_id", roomId);
    return count ?? 0;
  }, []);

  const value = useMemo<HubValue>(
    () => ({ compact, chats, loading, error, loadedAt, onlineUsers, reload, markRead, setFavorite, deleteChat, countMessages }),
    [compact, chats, loading, error, loadedAt, onlineUsers, reload, markRead, setFavorite, deleteChat, countMessages],
  );

  return <HubContext.Provider value={value}>{children}</HubContext.Provider>;
}
