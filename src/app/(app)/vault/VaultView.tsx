"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FolderInput, FolderPlus, Link2, Pencil, RefreshCw, RotateCcw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import type { Profile, ResourceItem } from "@/lib/types";
import { categoryLabel } from "@/lib/labels";
import { useNewIntent } from "@/lib/intent";
import { isDemoMode, supabase } from "@/lib/supabase";
import { clockTime, cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorBlock } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { DetailsPane } from "./DetailsPane";
import { EditDialog, MoveDialog, NewFolderDialog, ReplaceDialog, UploadDialog, type EditableFields, type MoveSubject } from "./Dialogs";
import { FileViews, FilesSkeleton, type ColumnId, type FolderInfo } from "./FileViews";
import { FolderRail, FolderSelect, type RailCounts } from "./FolderRail";
import { RowMenu, type MenuItem } from "./Menu";
import { Breadcrumb, FiltersButton, FiltersSheet, SearchBox, SelectionBar, SortSelect, TypeSelect, ViewSwitch } from "./Toolbar";
import {
  COLUMN_SORT,
  PAGE_SIZE,
  RESOURCE_COLUMNS,
  SORT_PRESETS,
  SUMMARY_COLUMNS,
  VIEW_MODES,
  compareFiles,
  crumbsFor,
  descendantIds,
  firstName,
  folderLabel,
  folderPath,
  foldersIn,
  likePattern,
  locationKey,
  locationName,
  plural,
  readUrlState,
  semesterOf,
  serverOrder,
  toResource,
  whenPhrase,
  writeUrlState,
  type Location,
  type Sort,
  type SummaryFile,
  type TypeFilter,
  type VaultFolder,
  type ViewMode,
} from "./lib";

/* ═══ Data ═══════════════════════════════════════════════════════════════════ */

interface Meta {
  folders: VaultFolder[];
  stars: Set<string>;
  /** Every active file, slim: counts, storage, the finding and search suggestions read these */
  files: SummaryFile[];
  loadedAt: Date | null;
  error: string | null;
}

interface ListParams {
  location: Location;
  searchAll: boolean;
  typeFilter: TypeFilter;
  query: string;
  sort: Sort;
  starIds: string[];
  uploaderIds: string[];
  includeDeleted: boolean;
}

interface ListState {
  key: string;
  scope: string;
  rows: ResourceItem[];
  page: number;
  hasMore: boolean;
  error: string | null;
  loadedAt: Date | null;
}

type DialogState =
  | { kind: "upload" }
  | { kind: "folder" }
  | { kind: "filters" }
  | { kind: "edit"; file: ResourceItem }
  | { kind: "replace"; file: ResourceItem }
  | { kind: "move"; subject: MoveSubject }
  | { kind: "delete"; files: ResourceItem[]; folders: VaultFolder[] };

const NEWEST: Sort = SORT_PRESETS[0].sort;
const VIEW_KEY = "chemsage-vault-view";
const RECENT_KEY = "recently_viewed_resources";
const NO_IDS: ReadonlySet<string> = new Set();

type RawRow = Parameters<typeof toResource>[0];

async function fetchFiles(params: ListParams, page: number): Promise<{ rows: ResourceItem[]; hasMore: boolean; error: string | null }> {
  let query = supabase.from("resources").select(RESOURCE_COLUMNS);
  if (!params.searchAll) {
    switch (params.location.kind) {
      case "root":
        query = query.is("folder_id", null);
        break;
      case "folder":
        query = query.eq("folder_id", params.location.id);
        break;
      case "semester":
        query = query.eq("semester", params.location.semester);
        break;
      case "starred":
        if (!params.starIds.length) return { rows: [], hasMore: false, error: null };
        query = query.in("id", params.starIds);
        break;
    }
  }
  if (params.query) {
    const pattern = likePattern(params.query);
    const clauses = [`title.ilike.${pattern}`, `subject.ilike.${pattern}`, `course_code.ilike.${pattern}`, ...params.uploaderIds.map((id) => `uploaded_by.eq.${id}`)];
    query = query.or(clauses.join(","));
  }
  if (params.typeFilter !== "all") query = query.eq("category", params.typeFilter);
  if (!params.includeDeleted) query = query.neq("status", "deleted");
  const order = serverOrder(params.sort);
  query = query.order(order.column, { ascending: order.ascending }).range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
  const { data, error } = await query;
  if (error) return { rows: [], hasMore: false, error: error.message };
  const rows = Array.isArray(data) ? (data as unknown as RawRow[]).map(toResource) : [];
  return { rows, hasMore: rows.length === PAGE_SIZE, error: null };
}

function readView(): ViewMode {
  try {
    const stored = window.localStorage.getItem(VIEW_KEY) as ViewMode | null;
    return stored && VIEW_MODES.includes(stored) ? stored : "details";
  } catch {
    return "details";
  }
}

function remember(file: ResourceItem) {
  try {
    const cached = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]") as ResourceItem[];
    const next = [file, ...cached.filter((item) => item.id !== file.id)].slice(0, 5);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: recents are a nicety.
  }
}

/** "Aldol condensation, mechanism notes", "2 files", "1 folder", "2 files and 1 folder" */
function describe(files: Array<{ title: string }>, folders: Array<{ name: string }>) {
  if (files.length + folders.length === 1) return files[0]?.title ?? folders[0]?.name ?? "";
  if (!folders.length) return plural(files.length, "file");
  if (!files.length) return plural(folders.length, "folder");
  return `${plural(files.length, "file")} and ${plural(folders.length, "folder")}`;
}

function focusRow(key: string) {
  window.requestAnimationFrame(() => {
    const target = Array.from(document.querySelectorAll<HTMLElement>(`[data-open-target="${CSS.escape(key)}"]`)).find(
      (element) => element.getClientRects().length > 0,
    );
    target?.focus({ preventScroll: true });
  });
}

/* ═══ The view ═══════════════════════════════════════════════════════════════ */

export function VaultView({ profile }: { profile: Profile }) {
  const isAdmin = profile.role === "admin";
  const [initial] = useState(readUrlState);

  const [location, setLocation] = useState<Location>(initial.location);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [sort, setSort] = useState<Sort>(initial.sort ?? NEWEST);
  const [viewMode, setViewModeState] = useState<ViewMode>(readView);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [searchAll, setSearchAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(initial.file);
  const [paneAnimate, setPaneAnimate] = useState(false);
  const [paneRevision, setPaneRevision] = useState(0);
  const [extraFile, setExtraFile] = useState<ResourceItem | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selState, setSelState] = useState<{ key: string; files: Set<string>; folders: Set<string>; anchor: string | null }>({
    key: "",
    files: new Set(),
    folders: new Set(),
    anchor: null,
  });
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [arrived, setArrived] = useState<Set<string>>(() => new Set());
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaNonce, setMetaNonce] = useState(0);
  const [list, setList] = useState<ListState | null>(null);
  const [listNonce, setListNonce] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  // The New menu and the dashboard open the upload dialog (?new=1 or the in-page event)
  useNewIntent(() => setDialog({ kind: "upload" }));

  const refresh = () => {
    setListNonce((value) => value + 1);
    setMetaNonce((value) => value + 1);
  };

  /* Search text settles for 250ms before it queries */
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  /* Folders, stars and the slim list of every active file */
  useEffect(() => {
    let live = true;
    const run = async () => {
      const [folderRes, starRes, fileRes] = await Promise.all([
        supabase.from("folders").select("*, creator:profiles!created_by(name)").eq("type", "general"),
        supabase.from("stars").select("resource_id").eq("user_id", profile.id).not("resource_id", "is", null),
        supabase.from("resources").select(SUMMARY_COLUMNS).eq("status", "active"),
      ]);
      if (!live) return;
      const failure = folderRes.error?.message ?? starRes.error?.message ?? fileRes.error?.message ?? null;
      setMeta((prev) => {
        if (failure) return prev ? { ...prev, error: failure } : { folders: [], stars: new Set(), files: [], loadedAt: null, error: failure };
        return {
          folders: Array.isArray(folderRes.data) ? (folderRes.data as VaultFolder[]) : [],
          stars: new Set((Array.isArray(starRes.data) ? (starRes.data as Array<{ resource_id: string }>) : []).map((row) => row.resource_id)),
          files: Array.isArray(fileRes.data) ? (fileRes.data as unknown as SummaryFile[]) : [],
          loadedAt: new Date(),
          error: null,
        };
      });
    };
    void run();
    return () => {
      live = false;
    };
  }, [profile.id, metaNonce]);

  /* The files in view */
  const uploaderKey = useMemo(() => {
    if (!query || !meta) return "";
    const needle = query.toLowerCase();
    return Array.from(new Set(meta.files.filter((file) => file.uploader?.name?.toLowerCase().includes(needle)).map((file) => file.uploaded_by)))
      .sort()
      .join(",");
  }, [meta, query]);
  const starKey = location.kind === "starred" && meta ? Array.from(meta.stars).sort().join(",") : "";
  const serverSort = sort.key === "uploader" ? NEWEST : sort;
  const scopeAll = searchAll && Boolean(query);

  const params = useMemo<ListParams>(
    () => ({
      location,
      searchAll: scopeAll,
      typeFilter,
      query,
      sort: serverSort,
      starIds: starKey ? starKey.split(",") : [],
      uploaderIds: uploaderKey ? uploaderKey.split(",") : [],
      includeDeleted: isAdmin,
    }),
    [location, scopeAll, typeFilter, query, serverSort, starKey, uploaderKey, isAdmin],
  );
  const paramsKey = JSON.stringify(params);
  const scopeKey = scopeAll ? "all" : locationKey(location);
  const waitingForStars = location.kind === "starred" && !meta;

  useEffect(() => {
    if (waitingForStars) return;
    let live = true;
    const run = async () => {
      const result = await fetchFiles(params, 0);
      if (!live) return;
      setList((prev) => {
        if (result.error) {
          const keep = prev !== null && prev.scope === scopeKey;
          return {
            key: paramsKey,
            scope: scopeKey,
            rows: keep ? prev.rows : [],
            page: keep ? prev.page : 0,
            hasMore: false,
            error: result.error,
            loadedAt: keep ? prev.loadedAt : null,
          };
        }
        return { key: paramsKey, scope: scopeKey, rows: result.rows, page: 1, hasMore: result.hasMore, error: null, loadedAt: new Date() };
      });
    };
    void run();
    return () => {
      live = false;
    };
  }, [params, paramsKey, scopeKey, listNonce, waitingForStars]);

  /* Uploads and edits by anyone arrive live; a new row fades in once */
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel(`vault-files-${profile.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "resources" }, (payload) => {
        const row = payload.new as { id?: string } | null;
        if (payload.eventType === "INSERT" && row?.id) {
          const id = row.id;
          setArrived((prev) => new Set(prev).add(id));
        }
        clearTimeout(timer);
        timer = setTimeout(() => {
          setListNonce((value) => value + 1);
          setMetaNonce((value) => value + 1);
        }, 400);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [profile.id]);

  /* The address bar follows the view: ?folder=, ?semester=, ?view=starred, ?sort=, ?file= */
  useEffect(() => {
    writeUrlState(location, sort, openId);
  }, [location, sort, openId]);

  /* ─── Derived rows ─────────────────────────────────────────────────────── */

  const folders = useMemo(() => meta?.folders ?? [], [meta]);
  const stars = meta?.stars ?? NO_IDS;
  const showSkeleton = !meta || !list || waitingForStars || (list.key !== paramsKey && list.scope !== scopeKey);
  const stale = Boolean(list) && list?.key !== paramsKey;

  const folderRows = useMemo(() => {
    if (!meta || location.kind === "starred" || typeFilter !== "all") return [];
    const needle = query.toLowerCase();
    const pool = scopeAll ? meta.folders : foldersIn(meta.folders, location);
    const matched = needle ? pool.filter((folder) => folder.name.toLowerCase().includes(needle)) : pool;
    const sign = sort.key === "title" && sort.dir === "desc" ? -1 : 1;
    return [...matched].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) * sign);
  }, [meta, location, typeFilter, query, scopeAll, sort]);

  const fileRows = useMemo(() => {
    if (!list) return [];
    let rows = list.rows;
    if (location.kind === "starred" && meta && !scopeAll) rows = rows.filter((file) => meta.stars.has(file.id));
    return [...rows].sort(compareFiles(sort));
  }, [list, location.kind, meta, scopeAll, sort]);

  const counts = useMemo<RailCounts & { bytesByFolder: Map<string, number> }>(() => {
    const byFolder = new Map<string, number>();
    const bySemester = new Map<string, number>();
    const bytesByFolder = new Map<string, number>();
    let bytes = 0;
    let starred = 0;
    for (const file of meta?.files ?? []) {
      bytes += file.file_size ?? 0;
      if (file.folder_id) {
        byFolder.set(file.folder_id, (byFolder.get(file.folder_id) ?? 0) + 1);
        bytesByFolder.set(file.folder_id, (bytesByFolder.get(file.folder_id) ?? 0) + (file.file_size ?? 0));
      }
      if (file.semester) bySemester.set(file.semester, (bySemester.get(file.semester) ?? 0) + 1);
      if (meta?.stars.has(file.id)) starred += 1;
    }
    return { all: meta?.files.length ?? 0, starred, byFolder, bySemester, bytes, bytesByFolder };
  }, [meta]);

  const folderInfo = (folder: VaultFolder): FolderInfo => ({
    files: counts.byFolder.get(folder.id) ?? 0,
    folders: folders.filter((candidate) => candidate.parent_id === folder.id).length,
    bytes: counts.bytesByFolder.get(folder.id) ?? 0,
  });

  /* The one finding: the newest file by someone else */
  const finding = useMemo(() => {
    if (!meta || (meta.error && !meta.loadedAt)) return null;
    const newest = meta.files
      .filter((file) => file.uploaded_by !== profile.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!newest) return meta.files.length ? `You uploaded all ${plural(meta.files.length, "file")} so far.` : "No files in the Vault yet.";
    const who = firstName(newest.uploader?.name) || "A classmate";
    const where = newest.course_code ? ` to ${newest.course_code}` : "";
    return `${who} added ${newest.title}${where} ${whenPhrase(newest.created_at)}.`;
  }, [meta, profile.id]);

  /* ─── Selection ───────────────────────────────────────────────────────── */

  const selKey = JSON.stringify([scopeKey, typeFilter, query]);
  const selection = selState.key === selKey ? selState : { key: selKey, files: NO_IDS, folders: NO_IDS, anchor: null };
  const selectedFiles = fileRows.filter((file) => selection.files.has(file.id));
  const selectedFolders = folderRows.filter((folder) => selection.folders.has(folder.id));
  const selCount = selectedFiles.length + selectedFolders.length;
  const orderedKeys = [...folderRows.map((folder) => `d:${folder.id}`), ...fileRows.map((file) => `f:${file.id}`)];

  const canManageFile = (file: { uploaded_by: string }) => isAdmin || file.uploaded_by === profile.id;
  const canManageFolder = (folder: VaultFolder) => isAdmin || folder.created_by === profile.id;
  const canMoveSelection = selCount > 0 && selectedFiles.every(canManageFile) && selectedFolders.every(canManageFolder);
  const canDeleteSelection = canMoveSelection && selectedFiles.every((file) => file.status !== "deleted");

  const toggle = (key: string, range: boolean) => {
    setSelState((prev) => {
      const base = prev.key === selKey ? prev : { key: selKey, files: new Set<string>(), folders: new Set<string>(), anchor: null };
      const files = new Set(base.files);
      const folderSet = new Set(base.folders);
      const bucket = (entry: string) => (entry.startsWith("f:") ? files : folderSet);
      if (range && base.anchor) {
        const from = orderedKeys.indexOf(base.anchor);
        const to = orderedKeys.indexOf(key);
        if (from >= 0 && to >= 0) {
          const [low, high] = from < to ? [from, to] : [to, from];
          orderedKeys.slice(low, high + 1).forEach((entry) => bucket(entry).add(entry.slice(2)));
          return { key: selKey, files, folders: folderSet, anchor: key };
        }
      }
      const set = bucket(key);
      const id = key.slice(2);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      return { key: selKey, files, folders: folderSet, anchor: key };
    });
  };

  const toggleAll = () => {
    const all = selCount > 0 && selCount === orderedKeys.length;
    setSelState({
      key: selKey,
      files: all ? new Set() : new Set(fileRows.map((file) => file.id)),
      folders: all ? new Set() : new Set(folderRows.map((folder) => folder.id)),
      anchor: null,
    });
  };

  const clearSelection = () => {
    setSelState({ key: selKey, files: new Set(), folders: new Set(), anchor: null });
    setSelectMode(false);
  };

  /* ─── The open file ───────────────────────────────────────────────────── */

  const openRecord = useMemo(() => {
    if (!openId) return null;
    return fileRows.find((file) => file.id === openId) ?? list?.rows.find((file) => file.id === openId) ?? (extraFile?.id === openId ? extraFile : null);
  }, [openId, fileRows, list, extraFile]);
  const missingId = openId && list && !showSkeleton && !openRecord ? openId : null;

  // A file opened from a link, a suggestion or the related list may live in another folder
  useEffect(() => {
    if (!missingId) return;
    let live = true;
    const run = async () => {
      const { data, error } = await supabase.from("resources").select(RESOURCE_COLUMNS).eq("id", missingId).maybeSingle();
      if (!live) return;
      if (data) {
        setExtraFile(toResource(data as unknown as RawRow));
        return;
      }
      setOpenId((current) => (current === missingId ? null : current));
      if (error) toast.error("Couldn't open the file", { description: error.message });
      else toast("That file is no longer in the Vault.");
    };
    void run();
    return () => {
      live = false;
    };
  }, [missingId]);

  const related = useMemo(() => {
    if (!openRecord) return [];
    return fileRows
      .filter(
        (file) =>
          file.id !== openRecord.id &&
          ((openRecord.course_code && file.course_code === openRecord.course_code) || (openRecord.subject && file.subject === openRecord.subject)),
      )
      .slice(0, 3);
  }, [openRecord, fileRows]);

  const openFile = (file: ResourceItem | string) => {
    const id = typeof file === "string" ? file : file.id;
    setPaneAnimate(openId === null);
    setOpenId(id);
    if (typeof file !== "string") remember(file);
  };

  const closePane = () => {
    const id = openId;
    setOpenId(null);
    if (id) focusRow(`f:${id}`);
  };

  /* ─── Navigation and filters ──────────────────────────────────────────── */

  const navigate = (next: Location) => {
    setLocation(next);
    setSearch("");
    setQuery("");
    setSearchAll(false);
    setSelectMode(false);
    setOpenId(null);
    setArrived(new Set());
  };

  const changeSearch = (value: string) => {
    setSearch(value);
    if (!value.trim()) {
      setQuery("");
      setSearchAll(false);
    }
  };

  const searchEverywhere = (text: string) => {
    setSearch(text);
    setQuery(text);
    setSearchAll(true);
  };

  const setViewMode = (mode: ViewMode) => {
    setViewModeState(mode);
    try {
      window.localStorage.setItem(VIEW_KEY, mode);
    } catch {
      // Not persisted; fine.
    }
  };

  const sortByColumn = (column: ColumnId) => {
    const spec = COLUMN_SORT[column];
    if (!spec) return;
    setSort((current) =>
      current.key === spec.key ? { key: spec.key, dir: current.dir === "asc" ? "desc" : "asc" } : { key: spec.key, dir: spec.first },
    );
  };

  /* ─── Actions ─────────────────────────────────────────────────────────── */

  const patchFile = (id: string, patch: Partial<ResourceItem>) => {
    setList((prev) => (prev ? { ...prev, rows: prev.rows.map((file) => (file.id === id ? { ...file, ...patch } : file)) } : prev));
    setExtraFile((prev) => (prev && prev.id === id ? { ...prev, ...patch } : prev));
  };

  const reloadFile = async (id: string) => {
    const { data } = await supabase.from("resources").select(RESOURCE_COLUMNS).eq("id", id).maybeSingle();
    if (data) patchFile(id, toResource(data as unknown as RawRow));
  };

  const download = async (file: ResourceItem) => {
    window.open(file.file_url, "_blank", "noopener,noreferrer");
    remember(file);
    const optimistic = (file.download_count ?? 0) + 1;
    patchFile(file.id, { download_count: optimistic });
    const { data } = await supabase.rpc("increment_download_count", { p_table: "resources", p_id: file.id });
    const count = typeof data === "number" ? data : optimistic;
    patchFile(file.id, { download_count: count });
    setMeta((prev) => (prev ? { ...prev, files: prev.files.map((item) => (item.id === file.id ? { ...item, download_count: count } : item)) } : prev));
  };

  const toggleStar = async (file: ResourceItem) => {
    if (!meta) return;
    const starred = meta.stars.has(file.id);
    const apply = (on: boolean) =>
      setMeta((prev) => {
        if (!prev) return prev;
        const next = new Set(prev.stars);
        if (on) next.add(file.id);
        else next.delete(file.id);
        return { ...prev, stars: next };
      });
    apply(!starred);
    const { error } = starred
      ? await supabase.from("stars").delete().eq("user_id", profile.id).eq("resource_id", file.id)
      : await supabase.from("stars").insert({ user_id: profile.id, resource_id: file.id });
    if (error) {
      apply(starred);
      toast.error(starred ? "Couldn't unstar the file" : "Couldn't star the file", { description: error.message });
    }
  };

  const copyLink = async (file: ResourceItem) => {
    try {
      await navigator.clipboard.writeText(new URL(file.file_url, window.location.origin).toString());
      toast(`Copied the link to ${file.title}.`);
    } catch {
      toast.error("Couldn't copy the link");
    }
  };

  const undoMove = async (subject: MoveSubject) => {
    const byFolder = new Map<string, string[]>();
    subject.files.forEach((file) => byFolder.set(file.folder_id ?? "", [...(byFolder.get(file.folder_id ?? "") ?? []), file.id]));
    const byParent = new Map<string, string[]>();
    subject.folders.forEach((folder) => byParent.set(folder.parent_id ?? "", [...(byParent.get(folder.parent_id ?? "") ?? []), folder.id]));
    const results = await Promise.all([
      ...[...byFolder].map(([folder, ids]) => supabase.from("resources").update({ folder_id: folder || null }).in("id", ids)),
      ...[...byParent].map(([parent, ids]) => supabase.from("folders").update({ parent_id: parent || null }).in("id", ids)),
    ]);
    const failure = results.find((result) => result.error)?.error;
    if (failure) toast.error("Couldn't undo the move", { description: failure.message });
    refresh();
  };

  const moveItems = async (subject: MoveSubject, destination: string | null): Promise<string | null> => {
    const fileIds = subject.files.map((file) => file.id);
    const folderIds = subject.folders.map((folder) => folder.id);
    if (fileIds.length) {
      const { error } = await supabase.from("resources").update({ folder_id: destination }).in("id", fileIds);
      if (error) return error.message;
    }
    if (folderIds.length) {
      const { error } = await supabase.from("folders").update({ parent_id: destination }).in("id", folderIds);
      if (error) return error.message;
    }
    setDialog(null);
    clearSelection();
    fileIds.forEach((id) => patchFile(id, { folder_id: destination }));
    refresh();
    const where = destination ? folderLabel(folders, destination) : "All files";
    toast(`Moved ${describe(subject.files, subject.folders)} to ${where}.`, {
      duration: 5000,
      action: { label: "Undo", onClick: () => void undoMove(subject) },
    });
    return null;
  };

  const deleteItems = async (files: ResourceItem[], doomed: VaultFolder[]) => {
    setDeleting(true);
    let failure: string | null = null;
    if (files.length) {
      const { error } = await supabase
        .from("resources")
        .update({ status: "deleted", updated_at: new Date().toISOString() })
        .in("id", files.map((file) => file.id));
      if (error) failure = error.message;
    }
    // Folders go for good (their own folders with them), so keep what Undo needs to put them back
    let snapshot: { rows: VaultFolder[]; inside: Array<{ id: string; folder_id: string }> } | null = null;
    if (!failure && doomed.length) {
      const tree = new Set<string>();
      doomed.forEach((folder) => {
        tree.add(folder.id);
        descendantIds(folders, folder.id).forEach((id) => tree.add(id));
      });
      const rows = folders
        .filter((folder) => tree.has(folder.id))
        .sort((a, b) => folderPath(folders, a.id).length - folderPath(folders, b.id).length)
        .map((folder) => {
          const row: VaultFolder = { ...folder };
          delete row.creator;
          return row;
        });
      const { data: inside } = await supabase.from("resources").select("id, folder_id").in("folder_id", Array.from(tree));
      // The database cascades to the folders inside and sets their files' folder to none; the demo store does it by hand
      if (isDemoMode) await supabase.from("resources").update({ folder_id: null }).in("folder_id", Array.from(tree));
      const { error } = await supabase
        .from("folders")
        .delete()
        .in("id", isDemoMode ? Array.from(tree) : doomed.map((folder) => folder.id));
      if (error) failure = error.message;
      else snapshot = { rows, inside: Array.isArray(inside) ? (inside as Array<{ id: string; folder_id: string }>) : [] };
    }
    setDeleting(false);
    if (failure) {
      toast.error("Couldn't delete", { description: failure });
      return;
    }
    setDialog(null);
    clearSelection();
    if (!isAdmin && openId && files.some((file) => file.id === openId)) setOpenId(null);
    refresh();
    const saved = snapshot;
    toast(`Deleted ${describe(files, doomed)}.`, {
      duration: 5000,
      action: {
        label: "Undo",
        onClick: () => {
          void (async () => {
            if (files.length) {
              const { error } = await supabase.from("resources").update({ status: "active" }).in("id", files.map((file) => file.id));
              if (error) toast.error("Couldn't restore the files", { description: error.message });
            }
            if (saved) {
              const { error } = await supabase.from("folders").insert(saved.rows);
              if (error) {
                toast.error("Couldn't restore the folders", { description: error.message });
              } else {
                const byFolder = new Map<string, string[]>();
                saved.inside.forEach((row) => byFolder.set(row.folder_id, [...(byFolder.get(row.folder_id) ?? []), row.id]));
                await Promise.all([...byFolder].map(([folder, ids]) => supabase.from("resources").update({ folder_id: folder }).in("id", ids)));
              }
            }
            refresh();
          })();
        },
      },
    });
  };

  const setStatus = async (file: ResourceItem, status: "active" | "deleted") =>
    supabase.from("resources").update({ status, updated_at: new Date().toISOString() }).eq("id", file.id);

  const restoreFile = async (file: ResourceItem) => {
    const { error } = await setStatus(file, "active");
    if (error) {
      toast.error("Couldn't restore the file", { description: error.message });
      return;
    }
    patchFile(file.id, { status: "active" });
    refresh();
    toast(`Restored ${file.title}.`, {
      duration: 5000,
      action: {
        label: "Undo",
        onClick: () => {
          void setStatus(file, "deleted").then(() => {
            patchFile(file.id, { status: "deleted" });
            refresh();
          });
        },
      },
    });
  };

  const onUploaded = (file: ResourceItem, path: string) => {
    setDialog(null);
    setArrived((prev) => new Set(prev).add(file.id));
    refresh();
    toast(`Uploaded ${file.title}.`, {
      duration: 5000,
      action: {
        label: "Undo",
        onClick: () => {
          void (async () => {
            const { error } = await supabase.from("resources").delete().eq("id", file.id);
            if (error) {
              toast.error("Couldn't undo the upload", { description: error.message });
              return;
            }
            await supabase.storage.from("resources").remove([path]);
            setOpenId((current) => (current === file.id ? null : current));
            refresh();
          })();
        },
      },
    });
  };

  const onFolderCreated = (folder: VaultFolder) => {
    setDialog(null);
    refresh();
    toast(`Created ${folder.name}.`, {
      duration: 5000,
      action: {
        label: "Undo",
        onClick: () => {
          void supabase
            .from("folders")
            .delete()
            .eq("id", folder.id)
            .then(({ error }) => {
              if (error) toast.error("Couldn't remove the folder", { description: error.message });
              if (location.kind === "folder" && location.id === folder.id) navigate({ kind: "root" });
              refresh();
            });
        },
      },
    });
  };

  const onSaved = (file: ResourceItem, previous: EditableFields, next: EditableFields) => {
    setDialog(null);
    patchFile(file.id, next);
    refresh();
    toast(`Saved changes to ${next.title}.`, {
      duration: 5000,
      action: {
        label: "Undo",
        onClick: () => {
          void supabase
            .from("resources")
            .update({
              ...previous,
              tags: previous.tags ?? [],
              subject: previous.subject ?? null,
              course_code: previous.course_code ?? null,
              semester: previous.semester ?? null,
              description: previous.description ?? null,
            })
            .eq("id", file.id)
            .then(({ error }) => {
              if (error) toast.error("Couldn't undo the changes", { description: error.message });
              else patchFile(file.id, previous);
              refresh();
            });
        },
      },
    });
  };

  const onReplaced = (file: ResourceItem, version: string) => {
    setDialog(null);
    setPaneRevision((value) => value + 1);
    void reloadFile(file.id);
    refresh();
    toast(`Replaced ${file.title}. It is now version ${version}.`);
  };

  const loadMore = async () => {
    if (!list || loadingMore || !list.hasMore) return;
    setLoadingMore(true);
    const result = await fetchFiles(params, list.page);
    setLoadingMore(false);
    if (result.error) {
      toast.error("Couldn't load more files", { description: result.error });
      return;
    }
    setList((prev) => {
      if (!prev || prev.key !== paramsKey) return prev;
      const seen = new Set(prev.rows.map((file) => file.id));
      return { ...prev, rows: [...prev.rows, ...result.rows.filter((file) => !seen.has(file.id))], page: prev.page + 1, hasMore: result.hasMore };
    });
  };

  /* ─── Menus ───────────────────────────────────────────────────────────── */

  const fileMenu = (file: ResourceItem, inPane = false): MenuItem[] => {
    const manage = canManageFile(file);
    const deleted = file.status === "deleted";
    return [
      { label: "Download", icon: Download, onSelect: () => void download(file), hidden: inPane || deleted },
      { label: "Copy link", icon: Link2, onSelect: () => void copyLink(file) },
      { label: "Move to", icon: FolderInput, onSelect: () => setDialog({ kind: "move", subject: { files: [file], folders: [] } }), hidden: !manage || deleted },
      { label: "Edit details", icon: Pencil, onSelect: () => setDialog({ kind: "edit", file }), hidden: !manage || deleted },
      { label: "Replace file", icon: RefreshCw, onSelect: () => setDialog({ kind: "replace", file }), hidden: !manage || deleted },
      { label: "Restore", icon: RotateCcw, onSelect: () => void restoreFile(file), hidden: !(isAdmin && deleted) },
      { label: "Delete", icon: Trash2, danger: true, onSelect: () => setDialog({ kind: "delete", files: [file], folders: [] }), hidden: !manage || deleted },
    ];
  };

  const folderMenu = (folder: VaultFolder): MenuItem[] =>
    canManageFolder(folder)
      ? [
          { label: "Move to", icon: FolderInput, onSelect: () => setDialog({ kind: "move", subject: { files: [], folders: [folder] } }) },
          { label: "Delete", icon: Trash2, danger: true, onSelect: () => setDialog({ kind: "delete", files: [], folders: [folder] }) },
        ]
      : [];

  const blockedAction = (verb: "move" | "delete") =>
    toast(`You can ${verb} only files and folders you added${isAdmin ? "" : ". Ask an admin for the rest"}.`);

  /* ─── Empty and search wording ────────────────────────────────────────── */

  const name = locationName(location, folders);
  const startUpload = () => setDialog({ kind: "upload" });
  const newFolder = () => setDialog({ kind: "folder" });

  let empty: { title: string; action: React.ReactNode } | null = null;
  if (!showSkeleton && !folderRows.length && !fileRows.length && !list?.error) {
    if (query) {
      empty = scopeAll
        ? {
            title: `No files match "${query}".`,
            action: (
              <Button variant="secondary" size="sm" onClick={() => changeSearch("")}>
                Clear search
              </Button>
            ),
          }
        : {
            title: `No files match "${query}" here.`,
            action: (
              <Button variant="secondary" size="sm" onClick={() => setSearchAll(true)}>
                Search all files
              </Button>
            ),
          };
    } else if (typeFilter !== "all") {
      empty = {
        title: `No ${categoryLabel(typeFilter).toLowerCase()} in ${name}.`,
        action: (
          <Button variant="secondary" size="sm" onClick={() => setTypeFilter("all")}>
            All types
          </Button>
        ),
      };
    } else if (location.kind === "starred") {
      empty = {
        title: "No starred files yet.",
        action: (
          <Button variant="secondary" size="sm" onClick={() => navigate({ kind: "root" })}>
            All files
          </Button>
        ),
      };
    } else {
      empty = {
        title: `No files in ${name} yet.`,
        action: (
          <Button variant="secondary" size="sm" onClick={startUpload}>
            Upload notes
          </Button>
        ),
      };
    }
  }

  const effectiveView: ViewMode = viewMode;
  const paneOpen = Boolean(openRecord);
  const crumbs = scopeAll ? [...crumbsFor({ kind: "root" }, folders).slice(0, 1), { label: "Search results", location }] : crumbsFor(location, folders);
  // On a phone the folder select names the place; the breadcrumb shows only for deeper paths
  const showPhoneCrumbs = crumbs.length > 2 || scopeAll;
  const checkboxes = selCount > 0 || selectMode;
  const floatingBar = selCount > 0 || selectMode;

  const uploadDefaults = {
    folderId: location.kind === "folder" ? location.id : null,
    semester: semesterOf(location, folders),
  };

  return (
    <div className="@container/vault">
      <PageHeader
        title="Resource Vault"
        finding={
          finding ??
          (meta ? null : <span aria-hidden="true" className="inline-block h-4 w-72 max-w-full animate-skeleton rounded-[var(--radius-bar)] bg-[var(--rule)] align-middle motion-reduce:animate-none" />)
        }
        actions={
          <>
            <Button variant="primary" onClick={startUpload}>
              <Upload size={16} strokeWidth={1.5} aria-hidden="true" />
              Upload notes
            </Button>
            <span className="hidden @xl/vault:inline-flex">
              <Button variant="secondary" onClick={newFolder}>
                <FolderPlus size={16} strokeWidth={1.5} aria-hidden="true" />
                New folder
              </Button>
            </span>
            <RowMenu label="More Vault actions" wrapperClassName="@xl/vault:hidden" items={[{ label: "New folder", icon: FolderPlus, onSelect: newFolder }]} />
          </>
        }
      />

      {/* Toolbar: one row on a wide sheet, two on a tablet; on a phone search and Filters, then the folder */}
      <div className={cn("flex flex-wrap items-center gap-2", selCount > 0 && "@4xl/vault:hidden")}>
        <Breadcrumb
          crumbs={crumbs}
          onNavigate={navigate}
          className={cn(
            "order-3 w-full @xl/vault:order-none @xl/vault:w-auto @xl/vault:min-w-48 @xl/vault:flex-1",
            !showPhoneCrumbs && "@max-xl/vault:hidden",
          )}
        />
        <SearchBox
          value={search}
          onChange={changeSearch}
          files={meta?.files ?? []}
          onPickFile={(id) => openFile(id)}
          onPickQuery={searchEverywhere}
          className="order-1 flex-1 @xl/vault:order-none @xl/vault:w-80 @xl/vault:flex-none"
        />
        <span className="order-2 @xl/vault:hidden">
          <FiltersButton onClick={() => setDialog({ kind: "filters" })} active={typeFilter !== "all"} />
        </span>
        <div className="order-4 flex w-full flex-wrap items-center gap-2 @xl/vault:order-none @4xl/vault:w-auto">
          <div className="min-w-40 flex-1 @4xl/vault:hidden">
            <FolderSelect folders={folders} counts={counts} location={location} onNavigate={navigate} disabled={!meta} />
          </div>
          <span className="@xl/vault:hidden">
            <Button
              variant="ghost"
              onClick={() => (selectMode ? clearSelection() : setSelectMode(true))}
              disabled={showSkeleton || (!folderRows.length && !fileRows.length)}
            >
              {selectMode ? "Cancel" : "Select"}
            </Button>
          </span>
          <div className="hidden @xl/vault:block">
            <TypeSelect value={typeFilter} onChange={setTypeFilter} className="w-44" />
          </div>
          <div className="hidden @xl/vault:block">
            <SortSelect sort={sort} onChange={setSort} className="w-48" />
          </div>
          <span className="hidden @xl/vault:inline-flex">
            <ViewSwitch value={viewMode} onChange={setViewMode} />
          </span>
        </div>
      </div>

      {selCount > 0 ? (
        <div className="hidden @4xl/vault:block">
          <SelectionBar
            count={selCount}
            canMove={canMoveSelection}
            canDelete={canDeleteSelection}
            onMove={() => (canMoveSelection ? setDialog({ kind: "move", subject: { files: selectedFiles, folders: selectedFolders } }) : blockedAction("move"))}
            onDelete={() => (canDeleteSelection ? setDialog({ kind: "delete", files: selectedFiles, folders: selectedFolders }) : blockedAction("delete"))}
            onClear={clearSelection}
          />
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-1 gap-4 @4xl/vault:grid-cols-12">
        <div className="hidden @4xl/vault:sticky @4xl/vault:top-4 @4xl/vault:col-span-3 @4xl/vault:-m-1 @4xl/vault:block @4xl/vault:max-h-[calc(100dvh-var(--topbar-h)-3rem)] @4xl/vault:self-start @4xl/vault:overflow-y-auto @4xl/vault:p-1">
          <FolderRail
            folders={folders}
            counts={counts}
            location={location}
            loading={!meta}
            error={meta?.error ?? null}
            lastUpdated={meta?.loadedAt ? clockTime(meta.loadedAt) : undefined}
            onRetry={() => setMetaNonce((value) => value + 1)}
            onNavigate={navigate}
          />
        </div>

        <section
          onKeyDown={(event) => {
            // Beside the list the pane is not an overlay, but Esc from the open row still closes it
            if (event.key === "Escape" && openId && !event.defaultPrevented) {
              event.preventDefault();
              closePane();
            }
          }}
          aria-labelledby="vault-files-heading"
          aria-busy={showSkeleton || stale || undefined}
          className={cn("@container/files min-w-0", paneOpen ? "@4xl/vault:col-span-5" : "@4xl/vault:col-span-9", floatingBar && "pb-20 @4xl/vault:pb-0")}
        >
          <h2 id="vault-files-heading" className="sr-only">
            {scopeAll ? "Search results in all files" : `Files in ${location.kind === "root" ? "All files" : name}`}
          </h2>

          {query && !showSkeleton ? (
            <div className="-mt-1 mb-1 flex flex-wrap items-center gap-x-3 text-sm text-[var(--muted)]">
              <p aria-live="polite">
                <span className="tabular">{plural(fileRows.length, "file")}</span> {fileRows.length === 1 ? "matches" : "match"} &quot;{query}&quot;{" "}
                {scopeAll ? "in all files" : `in ${location.kind === "root" ? "All files" : name}`}
              </p>
              {scopeAll ? (
                location.kind === "root" ? null : (
                  <button type="button" className="text-link" onClick={() => setSearchAll(false)}>
                    Search {name} only
                  </button>
                )
              ) : (
                <button type="button" className="text-link" onClick={() => setSearchAll(true)}>
                  Search all files
                </button>
              )}
            </div>
          ) : null}

          {list?.error ? (
            <ErrorBlock
              what="the Vault"
              lastUpdated={list.loadedAt ? clockTime(list.loadedAt) : undefined}
              onRetry={() => setListNonce((value) => value + 1)}
              className="mb-3"
            />
          ) : null}

          {showSkeleton ? (
            <FilesSkeleton view={effectiveView} paneOpen={paneOpen} />
          ) : empty ? (
            <EmptyState title={empty.title} action={empty.action} className="min-h-[var(--row-height)]" />
          ) : folderRows.length || fileRows.length ? (
            <FileViews
              view={effectiveView}
              paneOpen={paneOpen}
              folders={folderRows}
              files={fileRows}
              selection={selection}
              checkboxes={checkboxes}
              tapSelects={selectMode}
              openId={openId}
              stars={stars}
              sort={sort}
              arrived={arrived}
              folderInfo={folderInfo}
              fileMenu={(file) => fileMenu(file)}
              folderMenu={folderMenu}
              onOpenFile={openFile}
              onOpenFolder={(folder) => navigate({ kind: "folder", id: folder.id })}
              onToggle={toggle}
              onToggleAll={toggleAll}
              onStar={(file) => void toggleStar(file)}
              onSortColumn={sortByColumn}
            />
          ) : null}

          {!showSkeleton && list?.hasMore ? (
            <div className="mt-4 flex justify-center">
              <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>
                Load more
              </Button>
            </div>
          ) : null}
        </section>

        {openRecord ? (
          <DetailsPane
            key="details"
            file={openRecord}
            profile={profile}
            starred={stars.has(openRecord.id)}
            animate={paneAnimate}
            related={related}
            folders={folders}
            revision={paneRevision}
            menuItems={fileMenu(openRecord, true)}
            onClose={closePane}
            onDownload={() => void download(openRecord)}
            onStar={() => void toggleStar(openRecord)}
            onOpenRelated={(file) => openFile(file)}
          />
        ) : null}
      </div>

      {/* Phone and tablet: the selection bar docks above the bottom bar */}
      {floatingBar ? (
        <div className="fixed inset-x-3 bottom-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+12px)] z-50 rounded-full bg-[var(--overlay)] px-2 shadow-[var(--elev-lg)] md:bottom-4 @4xl/vault:hidden">
          <SelectionBar
            count={selCount}
            canMove={canMoveSelection}
            canDelete={canDeleteSelection}
            onMove={() => (canMoveSelection ? setDialog({ kind: "move", subject: { files: selectedFiles, folders: selectedFolders } }) : blockedAction("move"))}
            onDelete={() => (canDeleteSelection ? setDialog({ kind: "delete", files: selectedFiles, folders: selectedFolders }) : blockedAction("delete"))}
            onClear={clearSelection}
          />
        </div>
      ) : null}

      <p className="sr-only" aria-live="polite">
        {selCount ? `${selCount} selected` : ""}
      </p>

      {/* ─── Dialogs ─── */}
      {dialog?.kind === "upload" ? (
        <UploadDialog profileId={profile.id} folders={folders} defaults={uploadDefaults} onClose={() => setDialog(null)} onUploaded={onUploaded} />
      ) : null}
      {dialog?.kind === "folder" ? (
        <NewFolderDialog
          profileId={profile.id}
          isAdmin={isAdmin}
          folders={folders}
          location={location}
          onClose={() => setDialog(null)}
          onCreated={onFolderCreated}
        />
      ) : null}
      {dialog?.kind === "edit" ? (
        <EditDialog file={dialog.file} onClose={() => setDialog(null)} onSaved={(previous, next) => onSaved(dialog.file, previous, next)} />
      ) : null}
      {dialog?.kind === "replace" ? (
        <ReplaceDialog file={dialog.file} profileId={profile.id} onClose={() => setDialog(null)} onReplaced={(version) => onReplaced(dialog.file, version)} />
      ) : null}
      {dialog?.kind === "move" ? (
        <MoveDialog subject={dialog.subject} folders={folders} onClose={() => setDialog(null)} onMove={(destination) => moveItems(dialog.subject, destination)} />
      ) : null}
      <ConfirmDialog
        open={dialog?.kind === "delete"}
        onClose={() => setDialog(null)}
        onConfirm={() => {
          if (dialog?.kind === "delete") void deleteItems(dialog.files, dialog.folders);
        }}
        loading={deleting}
        confirmLabel="Delete"
        title={dialog?.kind === "delete" ? `Delete ${describe(dialog.files, dialog.folders)}?` : ""}
        description={dialog?.kind === "delete" ? deleteWording(dialog.files, dialog.folders) : ""}
      />
      <FiltersSheet
        open={dialog?.kind === "filters"}
        onClose={() => setDialog(null)}
        typeFilter={typeFilter}
        onType={setTypeFilter}
        sort={sort}
        onSort={setSort}
        view={viewMode}
        onView={setViewMode}
        storageBytes={counts.bytes}
      />
    </div>
  );
}

/** The delete confirm names what goes and what happens to it. */
function deleteWording(files: ResourceItem[], folders: VaultFolder[]) {
  const parts: string[] = [];
  if (files.length) {
    const names = files.slice(0, 2).map((file) => file.title);
    const more = files.length - names.length;
    const list = more > 0 ? `${names.join(", ")} and ${plural(more, "more file")}` : names.join(" and ");
    parts.push(files.length > 1 ? `${list} leave the Vault. Admins can restore them.` : "It leaves the Vault. Admins can restore it.");
  }
  if (folders.length) {
    parts.push(
      folders.length === 1
        ? `${folders[0].name} and any folders inside it are removed. Its files move to All files.`
        : `${folders.map((folder) => folder.name).join(", ")} and any folders inside them are removed. Their files move to All files.`,
    );
  }
  return parts.join(" ");
}
