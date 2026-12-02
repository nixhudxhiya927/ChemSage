"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { LIBRARY, PAGE_SIZE, searchPattern, type LibraryItem, type LibraryKind } from "@/lib/library";
import type { Course } from "@/lib/types";

/* ═══ Filters, kept in the URL so Back, reload and shared links all work ═══ */

export type SortKey = "newest" | "oldest" | "popular" | "name" | "year";

export interface LibraryFilters {
  q: string;
  semester: number | null;
  course: string | null;
  year: number | null;
  type: string | null;
  mine: boolean;
  sort: SortKey;
}

export const SORTS: Record<LibraryKind, Array<{ value: SortKey; label: string }>> = {
  paper: [
    { value: "year", label: "Exam year, newest first" },
    { value: "newest", label: "Recently added" },
    { value: "popular", label: "Most downloaded" },
    { value: "name", label: "Course code, A to Z" },
  ],
  note: [
    { value: "newest", label: "Recently added" },
    { value: "popular", label: "Most downloaded" },
    { value: "name", label: "Name, A to Z" },
    { value: "oldest", label: "Oldest first" },
  ],
};

const DEFAULT_SORT: Record<LibraryKind, SortKey> = { paper: "year", note: "newest" };

const numberParam = (value: string | null) => {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export function useLibraryFilters(kind: LibraryKind) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const filters = useMemo<LibraryFilters>(() => {
    const sort = params.get("sort") as SortKey | null;
    return {
      q: params.get("q") ?? "",
      semester: numberParam(params.get("sem")),
      course: params.get("course"),
      year: kind === "paper" ? numberParam(params.get("year")) : null,
      type: params.get("type"),
      mine: params.get("mine") === "1",
      sort: sort && SORTS[kind].some((option) => option.value === sort) ? sort : DEFAULT_SORT[kind],
    };
  }, [params, kind]);

  const openId = params.get("open");

  const write = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === "") next.delete(key);
        else next.set(key, value);
      }
      const query = next.toString();
      router.replace(`${pathname}${query ? `?${query}` : ""}`, { scroll: false });
    },
    [params, pathname, router],
  );

  const setFilter = useCallback(
    <K extends keyof LibraryFilters>(key: K, value: LibraryFilters[K]) => {
      const name = { q: "q", semester: "sem", course: "course", year: "year", type: "type", mine: "mine", sort: "sort" }[key];
      let text: string | null;
      if (typeof value === "boolean") text = value ? "1" : null;
      else if (value === null || value === undefined) text = null;
      else text = String(value);
      if (key === "sort" && value === DEFAULT_SORT[kind]) text = null;
      write({ [name]: text });
    },
    [kind, write],
  );

  const clearFilters = useCallback(() => write({ q: null, sem: null, course: null, year: null, type: null, mine: null }), [write]);
  const setOpen = useCallback((id: string | null) => write({ open: id }), [write]);

  const activeCount = [filters.q, filters.semester, filters.course, filters.year, filters.type, filters.mine || null].filter(
    (value) => value !== null && value !== "",
  ).length;

  return { filters, setFilter, clearFilters, activeCount, openId, setOpen };
}

/* ═══ Rows ════════════════════════════════════════════════════════════════════ */

export const ITEM_COLUMNS = "*, uploader:profiles!uploaded_by(id, name, roll_no)";

function applyFilters(kind: LibraryKind, filters: LibraryFilters, userId: string | undefined) {
  const spec = LIBRARY[kind];
  let query = supabase.from(spec.table).select(ITEM_COLUMNS, { count: "exact" });
  if (filters.q.trim()) query = query.ilike("search", searchPattern(filters.q));
  if (filters.semester) query = query.eq("semester", filters.semester);
  if (filters.course) query = query.eq("course_code", filters.course);
  if (kind === "paper" && filters.year) query = query.eq("year", filters.year);
  if (filters.type) query = query.eq(kind === "paper" ? "exam_type" : "category", filters.type);
  if (filters.mine && userId) query = query.eq("uploaded_by", userId);

  switch (filters.sort) {
    case "oldest":
      return query.order("created_at", { ascending: true });
    case "popular":
      return query.order("download_count", { ascending: false }).order("created_at", { ascending: false });
    case "name":
      return kind === "paper"
        ? query.order("course_code", { ascending: true, nullsFirst: false }).order("title", { ascending: true }).order("year", { ascending: false })
        : query.order("title", { ascending: true });
    case "year":
      return query.order("year", { ascending: false }).order("course_code", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false });
    default:
      return query.order("created_at", { ascending: false });
  }
}

export function useLibraryItems(kind: LibraryKind, filters: LibraryFilters, userId: string | undefined) {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);
  const key = JSON.stringify(filters);

  const load = useCallback(
    async (page: number) => {
      const request = ++requestRef.current;
      if (page === 0) setLoading(true);
      else setLoadingMore(true);
      const from = page * PAGE_SIZE;
      const { data, error: loadError, count } = await applyFilters(kind, filters, userId).range(from, from + PAGE_SIZE - 1);
      if (request !== requestRef.current) return;
      if (loadError) {
        setError(loadError.message);
      } else {
        setError(null);
        const rows = (data ?? []) as unknown as LibraryItem[];
        setItems((current) => (page === 0 ? rows : [...current, ...rows.filter((row) => !current.some((item) => item.id === row.id))]));
        setTotal(count ?? null);
      }
      setLoading(false);
      setLoadingMore(false);
    },
    // `key` stands in for `filters`, whose identity changes on every render of the parent
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind, key, userId],
  );

  useEffect(() => {
    void load(0);
  }, [load]);

  const hasMore = total !== null && items.length < total;
  const loadMore = useCallback(() => {
    if (loadingMore || loading || !hasMore) return;
    void load(Math.ceil(items.length / PAGE_SIZE));
  }, [hasMore, items.length, load, loading, loadingMore]);

  /** Local edits after an upload, edit or delete, without a refetch flash. */
  const patch = useCallback((id: string, next: Partial<LibraryItem> | null) => {
    setItems((current) =>
      next === null ? current.filter((item) => item.id !== id) : current.map((item) => (item.id === id ? ({ ...item, ...next } as LibraryItem) : item)),
    );
    if (next === null) setTotal((value) => (value === null ? value : Math.max(0, value - 1)));
  }, []);

  return { items, total, loading, loadingMore, error, hasMore, loadMore, reload: () => load(0), patch };
}

/** Fetches one item by id (for ?open= links to files outside the loaded page). */
export async function fetchItem(kind: LibraryKind, id: string) {
  const { data } = await supabase.from(LIBRARY[kind].table).select(ITEM_COLUMNS).eq("id", id).maybeSingle();
  return (data ?? null) as LibraryItem | null;
}

/* ═══ Facets and the course catalogue ═══════════════════════════════════════ */

export interface Facets {
  semesters: number[];
  years: number[];
  courses: Array<Pick<Course, "code" | "name" | "semester">>;
}

export function useFacets(kind: LibraryKind, version: number) {
  const [facets, setFacets] = useState<Facets>({ semesters: [], years: [], courses: [] });
  useEffect(() => {
    let alive = true;
    void supabase.rpc("library_facets", { p_kind: kind }).then(({ data }) => {
      if (alive && data) setFacets(data as Facets);
    });
    return () => {
      alive = false;
    };
  }, [kind, version]);
  return facets;
}

export function useCourses() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(async () => {
    const { data } = await supabase.from("courses").select("*").order("code");
    setCourses((data ?? []) as Course[]);
    setLoaded(true);
  }, []);
  useEffect(() => {
    let alive = true;
    void supabase
      .from("courses")
      .select("*")
      .order("code")
      .then(({ data }) => {
        if (!alive) return;
        setCourses((data ?? []) as Course[]);
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);
  return { courses, loaded, reload, setCourses };
}

/** Ids of the files this person has downloaded before, to mark them in the list. */
export function useMyDownloads(kind: LibraryKind, userId: string | undefined) {
  const [ids, setIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!userId) return;
    const column = kind === "paper" ? "paper_id" : "resource_id";
    let alive = true;
    void supabase
      .from("downloads")
      .select(column)
      .eq("user_id", userId)
      .not(column, "is", null)
      .limit(1000)
      .then(({ data }) => {
        if (!alive) return;
        setIds(new Set(((data ?? []) as Array<Record<string, string>>).map((row) => row[column])));
      });
    return () => {
      alive = false;
    };
  }, [kind, userId]);
  const mark = useCallback((id: string) => setIds((current) => new Set(current).add(id)), []);
  return { downloaded: ids, mark };
}
