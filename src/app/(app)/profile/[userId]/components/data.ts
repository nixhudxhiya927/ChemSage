"use client";

import { useCallback, useEffect, useState } from "react";
import { FileText, MessageSquare, ScrollText, Star, User, Users, type LucideIcon } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { categoryLabel, courseShort } from "@/lib/labels";
import type { Profile } from "@/lib/types";

type Row = Record<string, unknown>;

const str = (value: unknown) => (typeof value === "string" ? value : "");
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : Number(value) || 0);

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const firstNameOf = (name?: string | null) => (name ?? "").trim().split(/\s+/)[0] || "This student";
export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** "SN1 vs SN2, comparison table" reads as "SN1 vs SN2" in a sentence. */
export function shortTitle(title: string) {
  const head = title.split(",")[0].replace(/\s*\([^)]*\)\s*$/, "").trim();
  return head || title;
}

/** "A, B and C" */
export function listOf(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/* ═══ A block's data ═════════════════════════════════════════════════════════
 * Loads when the key is known; a failed load keeps what loaded before and Retry reloads
 * only this block. The view is keyed by the person, so nothing carries across profiles.
 */
export interface Source<T> {
  data: T | null;
  error: boolean;
  loading: boolean;
  updatedAt: Date | null;
  retry: () => void;
  set: (change: (data: T) => T) => void;
}

export function useSource<T>(key: string | null, load: (key: string) => Promise<T>): Source<T> {
  const [state, setState] = useState<{ data: T | null; error: boolean; loading: boolean; updatedAt: Date | null }>({
    data: null,
    error: false,
    loading: true,
    updatedAt: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    load(key).then(
      (data) => {
        if (alive) setState({ data, error: false, loading: false, updatedAt: new Date() });
      },
      () => {
        if (alive) setState((current) => ({ ...current, error: true, loading: false }));
      },
    );
    return () => {
      alive = false;
    };
  }, [key, load, attempt]);

  const retry = useCallback(() => {
    setState((current) => ({ ...current, error: false, loading: true }));
    setAttempt((n) => n + 1);
  }, []);

  const set = useCallback((change: (data: T) => T) => {
    setState((current) => (current.data == null ? current : { ...current, data: change(current.data) }));
  }, []);

  return { ...state, retry, set };
}

/* ═══ Contribution figures ═══════════════════════════════════════════════════ */

export interface ProfileStats {
  uploads: number;
  downloads: number;
  /** The upload with the most downloads */
  top: { title: string; downloads: number } | null;
  starred: number;
  /** "2 files, 1 paper" when the breakdown is readable, else empty */
  starredCaption: string;
  circles: number;
  circleNames: string[];
  activityCount: number | null;
}

interface Analytics {
  bookmarks?: number;
  circles_joined?: number;
  activity_count?: number;
}

/**
 * Uploads and downloads come from the person's own files and papers; starred and circle
 * counts prefer the readable rows and fall back to the profile analytics RPC when row-level
 * security hides them.
 */
export async function loadProfileStats(userId: string): Promise<ProfileStats> {
  const [files, papers, stars, members, analytics] = await Promise.all([
    supabase.from("resources").select("id, title, download_count, status").eq("uploaded_by", userId),
    supabase.from("exam_papers").select("id, subject, course_code, exam_type, year, download_count, status").eq("uploaded_by", userId),
    supabase.from("stars").select("id, resource_id, paper_id, room_id").eq("user_id", userId),
    supabase.from("room_members").select("room_id").eq("user_id", userId),
    supabase.rpc("get_profile_analytics", { p_user_id: userId }),
  ]);
  if (files.error) throw files.error;

  const fileRows = ((files.data ?? []) as Row[]).filter((row) => row.status !== "deleted");
  const paperRows = papers.error ? [] : ((papers.data ?? []) as Row[]).filter((row) => row.status !== "deleted");
  const uploads = [
    ...fileRows.map((row) => ({ title: str(row.title), downloads: num(row.download_count) })),
    ...paperRows.map((row) => ({
      title: [courseShort(str(row.course_code)) || str(row.subject), str(row.exam_type), row.year ? String(row.year) : ""].filter(Boolean).join(" "),
      downloads: num(row.download_count),
    })),
  ];
  const top = uploads.reduce<{ title: string; downloads: number } | null>((best, item) => (!best || item.downloads > best.downloads ? item : best), null);

  const facts = (analytics.error ? null : (analytics.data as Analytics | null)) ?? null;

  const starRows = stars.error ? null : ((stars.data ?? []) as Row[]);
  const starred = facts?.bookmarks ?? starRows?.length ?? 0;
  let starredCaption = "";
  if (starRows && starRows.length === starred && starred > 0) {
    const fileStars = starRows.filter((row) => row.resource_id).length;
    const paperStars = starRows.filter((row) => row.paper_id).length;
    const roomStars = starRows.filter((row) => row.room_id).length;
    starredCaption = [fileStars ? plural(fileStars, "file") : "", paperStars ? plural(paperStars, "paper") : "", roomStars ? plural(roomStars, "circle") : ""].filter(Boolean).join(", ");
  }

  let circles = facts?.circles_joined ?? 0;
  let circleNames: string[] = [];
  if (!members.error) {
    const ids = ((members.data ?? []) as Row[]).map((row) => str(row.room_id)).filter((id) => id && id !== "global");
    if (ids.length) {
      const rooms = await supabase.from("rooms").select("id, name, is_public").in("id", ids);
      if (!rooms.error) {
        const open = ((rooms.data ?? []) as Row[]).filter((room) => room.is_public && room.id !== "global");
        circles = open.length;
        circleNames = open.map((room) => str(room.name)).filter(Boolean);
      }
    } else {
      circles = 0;
    }
  }

  return {
    uploads: uploads.length,
    downloads: uploads.reduce((total, item) => total + item.downloads, 0),
    top,
    starred,
    starredCaption,
    circles,
    circleNames,
    activityCount: typeof facts?.activity_count === "number" ? facts.activity_count : null,
  };
}

/* ═══ Activity ═══════════════════════════════════════════════════════════════ */

export interface ActivityItem {
  id: string;
  icon: LucideIcon;
  title: string;
  where: string;
  href?: string;
  at: string;
}

const clean = (text: string) => text.replace(/[“”"]/g, "").replace(/!+$/, "").trim();

function describe(row: Row, roomNames: Map<string, string>): ActivityItem {
  const details = (row.details && typeof row.details === "object" ? row.details : {}) as Row;
  const action = str(row.action_type);
  const target = str(row.target_type);
  const targetId = str(row.target_id);
  const title = clean(str(details.title));
  const base = { id: str(row.id), at: str(row.created_at) };

  if (target === "resource") {
    const verb = action.startsWith("edit") ? "Updated" : action === "star" ? "Starred" : "Uploaded";
    return {
      ...base,
      icon: action === "star" ? Star : FileText,
      title: title ? `${verb} ${title}` : `${verb} a file`,
      where: details.category ? `Vault, ${categoryLabel(str(details.category))}` : "Vault",
      href: "/vault",
    };
  }
  if (target === "paper") {
    const subject = clean(str(details.subject));
    return {
      ...base,
      icon: ScrollText,
      title: `${action.startsWith("edit") ? "Updated" : "Contributed"} ${subject || "a past paper"}`,
      where: "Past papers",
      href: subject ? `/archive?q=${encodeURIComponent(subject)}` : "/archive",
    };
  }
  if (target === "room") {
    const name = clean(str(details.name)) || roomNames.get(targetId) || "a circle";
    return {
      ...base,
      icon: Users,
      title: `${action.startsWith("create") ? "Created" : "Joined"} ${name}`,
      where: "Circles",
      href: targetId ? `/groups/${encodeURIComponent(targetId)}` : "/groups",
    };
  }
  if (action === "earn_star") return { ...base, icon: Star, title: "Received a star on an upload", where: "Vault", href: "/vault" };
  if (target === "profile") return { ...base, icon: User, title: "Updated profile", where: "Profile" };
  const fallback = clean(str(row.description)) || action.replace(/_/g, " ");
  return { ...base, icon: MessageSquare, title: fallback.charAt(0).toUpperCase() + fallback.slice(1), where: "ChemSAGE" };
}

/** The latest 20 events, newest first. Circle joins store only the room id, so names are looked up. */
export async function loadActivity(userId: string): Promise<ActivityItem[]> {
  const { data, error } = await supabase
    .from("activity_feed")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw error;
  const rows = (data ?? []) as Row[];

  const unnamed = rows
    .filter((row) => row.target_type === "room" && !(row.details && typeof row.details === "object" && (row.details as Row).name))
    .map((row) => str(row.target_id))
    .filter(Boolean);
  const roomNames = new Map<string, string>();
  if (unnamed.length) {
    const rooms = await supabase.from("rooms").select("id, name").in("id", unnamed);
    ((rooms.data ?? []) as Row[]).forEach((room) => roomNames.set(str(room.id), str(room.name)));
  }
  return rows.map((row) => describe(row, roomNames));
}

/* ═══ Completeness ═══════════════════════════════════════════════════════════
 * The weights the profile has always used: photo 15, banner 10, bio 15, interests 20,
 * subjects 20, name with programme and batch 10, a first contribution 10.
 */
export interface CompletenessField {
  key: string;
  label: string;
  weight: number;
  done: boolean;
  /** Where to add it: a profile tab or another view */
  tab?: string;
  href?: string;
  locked?: boolean;
}

export function completenessOf(profile: Profile, activityCount: number | null) {
  const fields: CompletenessField[] = [
    { key: "photo", label: "Profile photo", weight: 15, done: Boolean(profile.avatar_url), tab: "media" },
    { key: "banner", label: "Banner image", weight: 10, done: Boolean(profile.banner_url), tab: "media" },
    { key: "bio", label: "Bio", weight: 15, done: Boolean(profile.bio?.trim()), tab: "personal" },
    { key: "interests", label: "Research interests", weight: 20, done: Boolean(profile.academic_interests?.length), tab: "academic" },
    { key: "subjects", label: "Preferred subjects", weight: 20, done: Boolean(profile.preferred_subjects?.length), tab: "academic" },
    { key: "identity", label: "Programme and batch", weight: 10, done: Boolean(profile.name && profile.programme && profile.batch_year), locked: true },
    { key: "activity", label: "A first contribution", weight: 10, done: (activityCount ?? 0) > 0, href: "/vault?new=1" },
  ];
  const percent = Math.min(100, fields.reduce((total, field) => total + (field.done ? field.weight : 0), 0));
  return { percent, missing: fields.filter((field) => !field.done) };
}

/* ═══ The finding under the h1 ═══════════════════════════════════════════════ */

export function profileFinding(profile: Profile, isOwner: boolean, stats: ProfileStats, percent: number) {
  const first = firstNameOf(profile.name);
  if (!stats.uploads) {
    return isOwner ? `No uploads yet; your profile is ${percent}% complete.` : `${first} has not uploaded anything yet.`;
  }
  const whose = isOwner ? "Your" : `${first}'s`;
  const head =
    stats.uploads === 1
      ? `${whose} upload has ${plural(stats.downloads, "download")}`
      : `${whose} ${stats.uploads} uploads have ${plural(stats.downloads, "download")}`;
  if (stats.uploads > 1 && stats.top && stats.top.downloads > 0) {
    const sentence = `${head}; ${shortTitle(stats.top.title)} leads with ${stats.top.downloads}.`;
    if (wordCount(sentence) <= 12) return sentence;
  }
  return `${head}.`;
}

/** "CY25B013, BS 2025, Admin" */
export function identityLine(profile: Profile) {
  const badge = profile.programme && profile.batch_year ? `${profile.programme} ${profile.batch_year}` : profile.programme || "";
  return [profile.roll_no, badge, profile.role === "admin" ? "Admin" : ""].filter(Boolean).join(", ");
}
