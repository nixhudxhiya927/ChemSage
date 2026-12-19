"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { LIBRARY, PAGE_SIZE, searchPattern, type LibraryItem, type LibraryKind } from "@/lib/library";
import type { Course } from "@/lib/types";

type LibraryLayout = "list" | "folders";
const LAYOUT_KEY = "chemsage-library-layout";

/* ═══ Filters, kept in the URL so Back, reload and shared links all work ═══ */

type SortKey = "newest" | "oldest" | "popular" | "name" | "year";

interface LibraryFilters {
  q: string;
  semester: number | null;
  course: string | null;
  year: number | null;
  type: string | null;
  mine: boolean;
  sort: SortKey;
  /** Folders view: the folder inside the chosen course (null: files not in a folder) */
  folder: string | null;
  layout: LibraryLayout;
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
      folder: params.get("folder"),
      layout: params.get("layout") === "folders" ? "folders" : "list",
    };
  }, [params, kind]);

  const openId = params.get("open");
  const previewId = params.get("preview");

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
      const name = { q: "q", semester: "sem", course: "course", year: "year", type: "type", mine: "mine", sort: "sort", folder: "folder", layout: "layout" }[key];
      let text: string | null;
      if (typeof value === "boolean") text = value ? "1" : null;
      else if (value === null || value === undefined) text = null;
      else text = String(value);
      if (key === "sort" && value === DEFAULT_SORT[kind]) text = null;
      if (key === "layout") {
        if (value === "list") text = null;
        try {
          window.localStorage.setItem(LAYOUT_KEY, String(value));
        } catch {
          // Not remembered: the URL still holds it.
        }
        write({ layout: text, folder: null });
        return;
      }
      // A different course closes the folder that belonged to the old one
      write(key === "course" ? { course: text, folder: null } : { [name]: text });
    },
    [kind, write],
  );

  const clearFilters = useCallback(() => write({ q: null, sem: null, course: null, year: null, type: null, mine: null, folder: null }), [write]);
  const setOpen = useCallback((id: string | null) => write({ open: id }), [write]);
  const setPreview = useCallback((id: string | null) => write({ preview: id }), [write]);
  const goTo = useCallback((course: string | null, folder: string | null = null) => write({ course, folder }), [write]);

  // The last layout someone picked comes back on their next visit
  const hasLayoutParam = params.has("layout");
  useEffect(() => {
    if (hasLayoutParam) return;
    try {
      if (window.localStorage.getItem(LAYOUT_KEY) === "folders") write({ layout: "folders" });
    } catch {
      // Storage unavailable: stay on the list.
    }
    // Only on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeCount = [filters.q, filters.semester, filters.course, filters.year, filters.type, filters.mine || null].filter(
    (value) => value !== null && value !== "",
  ).length;

  return { filters, setFilter, clearFilters, activeCount, openId, setOpen, previewId, setPreview, goTo };
}

/* ═══ Rows ════════════════════════════════════════════════════════════════════ */

const ITEM_COLUMNS = "*, uploader:profiles!uploaded_by(id, name, roll_no), mover:profiles!moved_by(id, name)";
/** Before migration 021 there is no moved_by column to embed. */
export const LEGACY_ITEM_COLUMNS = "*, uploader:profiles!uploaded_by(id, name, roll_no)";

/** The library is "unfiled" for files without a course: ?course=none */
export const UNFILED = "none";

function applyFilters(kind: LibraryKind, filters: LibraryFilters, userId: string | undefined, columns: string) {
  const spec = LIBRARY[kind];
  let query = supabase.from(spec.table).select(columns, { count: "exact" });
  if (filters.q.trim()) query = query.ilike("search", searchPattern(filters.q));
  if (filters.semester) query = query.eq("semester", filters.semester);
  if (filters.course === UNFILED) query = query.is("course_code", null);
  else if (filters.course) query = query.eq("course_code", filters.course);
  if (filters.layout === "folders" && filters.course && filters.course !== UNFILED && !filters.q.trim()) {
    query = filters.folder ? query.eq("folder_id", filters.folder) : query.is("folder_id", null);
  }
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

let legacyColumns = false;

/** Rows with the mover embedded; falls back to the older columns until migration 021 runs. */
async function selectPage(kind: LibraryKind, filters: LibraryFilters, userId: string | undefined, from: number) {
  const run = (columns: string) => applyFilters(kind, filters, userId, columns).range(from, from + PAGE_SIZE - 1);
  if (!legacyColumns) {
    const result = await run(ITEM_COLUMNS);
    if (!result.error || !/moved_by|folder_id|relationship/i.test(result.error.message)) return result;
    legacyColumns = true;
  }
  return run(LEGACY_ITEM_COLUMNS);
}

export function useLibraryItems(kind: LibraryKind, filters: LibraryFilters, userId: string | undefined, enabled = true) {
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
      const { data, error: loadError, count } = await selectPage(kind, filters, userId, from);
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
    if (enabled) void load(0);
  }, [load, enabled]);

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
  const first = await supabase.from(LIBRARY[kind].table).select(ITEM_COLUMNS).eq("id", id).maybeSingle();
  if (!first.error) return (first.data ?? null) as unknown as LibraryItem | null;
  const { data } = await supabase.from(LIBRARY[kind].table).select(LEGACY_ITEM_COLUMNS).eq("id", id).maybeSingle();
  return (data ?? null) as unknown as LibraryItem | null;
}

/* ═══ Facets and the course catalogue ═══════════════════════════════════════ */

interface Facets {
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

/* ═══ Folders ═════════════════════════════════════════════════════════════════ */

export interface TreeFolder {
  id: string;
  name: string;
  files: number;
  created_by: string | null;
}

export interface TreeCourse {
  code: string;
  name: string;
  semester: number | null;
  files: number;
  loose: number;
  folders: TreeFolder[];
}

export interface LibraryTree {
  unfiled: number;
  courses: TreeCourse[];
}

/** Every course with files or folders in this library, with counts (library_tree in migration 021). */
export function useLibraryTree(kind: LibraryKind, version: number, enabled = true) {
  const [tree, setTree] = useState<LibraryTree | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void supabase.rpc("library_tree", { p_kind: kind }).then(({ data, error: loadError }) => {
      if (!alive) return;
      if (loadError) setError(/library_tree/.test(loadError.message) ? "Folders arrive with the next database update." : loadError.message);
      else {
        setError(null);
        setTree((data as LibraryTree | null) ?? { unfiled: 0, courses: [] });
      }
    });
    return () => {
      alive = false;
    };
  }, [kind, version, enabled]);
  return { tree, error };
}
