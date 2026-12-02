"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { ExamPaper, Profile, ProfileContact, ResourceItem } from "@/lib/types";

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const firstNameOf = (name?: string | null) => (name ?? "").trim().split(/\s+/)[0] || "This student";

/** "A, B and C" */
export function listOf(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "CY25B013, BS 2025" */
export function identityLine(profile: Profile) {
  const badge = profile.programme && profile.batch_year ? `${profile.programme} ${profile.batch_year}` : profile.programme || "";
  return [profile.roll_no, badge].filter(Boolean).join(", ");
}

/* ═══ A block's data ═════════════════════════════════════════════════════════
 * Loads when the key is known; a failed load keeps what loaded before and Retry reloads
 * only this block. The view is keyed by the person, so nothing carries across profiles.
 */
export interface Source<T> {
  data: T | null;
  error: boolean;
  loading: boolean;
  retry: () => void;
  set: (change: (data: T) => T) => void;
}

export function useSource<T>(key: string | null, load: (key: string) => Promise<T>): Source<T> {
  const [state, setState] = useState<{ data: T | null; error: boolean; loading: boolean }>({ data: null, error: false, loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    load(key).then(
      (data) => {
        if (alive) setState({ data, error: false, loading: false });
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

/* ═══ Contributions ══════════════════════════════════════════════════════════ */

export type ContributionPaper = Pick<ExamPaper, "id" | "title" | "exam_type" | "year" | "semester" | "course_code" | "file_url" | "file_type" | "download_count" | "created_at">;
export type ContributionNote = Pick<ResourceItem, "id" | "title" | "category" | "semester" | "course_code" | "file_url" | "file_type" | "download_count" | "created_at">;

export interface Contributions {
  papers: ContributionPaper[];
  notes: ContributionNote[];
  downloads: number;
}

export async function loadContributions(userId: string): Promise<Contributions> {
  const [papers, notes] = await Promise.all([
    supabase
      .from("exam_papers")
      .select("id, title, exam_type, year, semester, course_code, file_url, file_type, download_count, created_at")
      .eq("uploaded_by", userId)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("resources")
      .select("id, title, category, semester, course_code, file_url, file_type, download_count, created_at")
      .eq("uploaded_by", userId)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  if (papers.error) throw papers.error;
  if (notes.error) throw notes.error;
  const paperRows = (papers.data ?? []) as ContributionPaper[];
  const noteRows = (notes.data ?? []) as ContributionNote[];
  const downloads = [...paperRows, ...noteRows].reduce((total, row) => total + (Number(row.download_count) || 0), 0);
  return { papers: paperRows, notes: noteRows, downloads };
}

/* ═══ Contact ════════════════════════════════════════════════════════════════ */

/** The person's phone row, or null when they have none or keep it to themselves (RLS hides it). */
export async function loadContact(userId: string): Promise<ProfileContact | null> {
  const { data, error } = await supabase.from("profile_contacts").select("user_id, phone, phone_visible, updated_at").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return (data as ProfileContact | null) ?? null;
}
