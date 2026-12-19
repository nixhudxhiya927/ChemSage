"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowDownUp, FolderTree, List, Plus, Search, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Modal";
import { FilterChip, MenuItem, Popover } from "@/components/ui/Menu";
import { ContributeDialog } from "./ContributeDialog";
import { DetailsPanel } from "./DetailsPanel";
import { FileViewer } from "./FileViewer";
import { CourseBar, FolderGrid } from "./FolderView";
import { MoveDialog } from "./MoveDialog";
import { QuotaMeter } from "./QuotaMeter";
import { FileRow, FileRowSkeleton, LibraryHeaderRow, rowTitle } from "./FileRow";
import { SORTS, UNFILED, fetchItem, useCourses, useFacets, useLibraryFilters, useLibraryItems, useLibraryTree, useMyDownloads } from "./useLibrary";
import { useNewIntent } from "@/lib/intent";
import { supabase } from "@/lib/supabase";
import {
  EXAM_TYPES,
  LIBRARY,
  NOTE_CATEGORIES,
  categoryLabel,
  countLabel,
  currentSemester,
  openLibraryFile,
  storageLocation,
  type LibraryItem,
  type LibraryKind,
} from "@/lib/library";
import type { Course, Profile } from "@/lib/types";
import { cn } from "@/lib/utils";

const COPY: Record<LibraryKind, { lead: string; action: string; empty: string; emptyAction: string; search: string }> = {
  paper: {
    lead: "Quizzes, mid-sems and end-sems shared by the department. Filter by semester, course, year or exam.",
    action: "Contribute a paper",
    empty: "No past papers yet.",
    emptyAction: "Be the first to contribute one",
    search: "Search by course code, course name, year or instructor",
  },
  note: {
    lead: "Notes, lab manuals, assignments and references, filed by semester and course.",
    action: "Upload",
    empty: "The Vault is empty.",
    emptyAction: "Upload the first file",
    search: "Search titles, courses, tags and descriptions",
  },
};

export function LibraryView({ kind, profile }: { kind: LibraryKind; profile: Profile }) {
  const spec = LIBRARY[kind];
  const copy = COPY[kind];
  const { filters, setFilter, clearFilters, activeCount, openId, setOpen, previewId, setPreview, goTo } = useLibraryFilters(kind);
  const folders = filters.layout === "folders";
  // Folders view with nothing chosen shows the course folders instead of a list
  const showGrid = folders && !filters.course && !filters.q.trim() && !filters.mine && !filters.type && !filters.year;
  const { items, total, loading, loadingMore, error, hasMore, loadMore, reload, patch } = useLibraryItems(kind, filters, profile.id, !showGrid);
  const [facetVersion, setFacetVersion] = useState(0);
  const facets = useFacets(kind, facetVersion);
  const { tree, error: treeError } = useLibraryTree(kind, facetVersion, folders);
  const { courses, setCourses } = useCourses();
  const { downloaded, mark } = useMyDownloads(kind, profile.id);

  const [contributeOpen, setContributeOpen] = useState(false);
  const [editing, setEditing] = useState<LibraryItem | null>(null);
  const [deleting, setDeleting] = useState<LibraryItem | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [moving, setMoving] = useState<LibraryItem | null>(null);
  const [fetched, setFetched] = useState<LibraryItem | null>(null);
  const [fetchedPreview, setFetchedPreview] = useState<LibraryItem | null>(null);
  const localOpen = openId ? (items.find((item) => item.id === openId) ?? null) : null;
  const openItem = openId ? (localOpen ?? (fetched?.id === openId ? fetched : null)) : null;
  const localPreview = previewId ? (items.find((item) => item.id === previewId) ?? (openItem?.id === previewId ? openItem : null)) : null;
  const previewItem = previewId ? (localPreview ?? (fetchedPreview?.id === previewId ? fetchedPreview : null)) : null;

  useNewIntent(() => setContributeOpen(true));
  const mySemester = currentSemester(profile.batch_year);

  /* ─── Search box: typed text reaches the URL a moment after typing stops ─── */
  const [searchText, setSearchText] = useState(filters.q);
  const [seenQ, setSeenQ] = useState(filters.q);
  if (seenQ !== filters.q) {
    // The URL changed (Back, Clear all, a link): follow it, unless it is our own debounced write
    setSeenQ(filters.q);
    if (filters.q !== searchText.trim()) setSearchText(filters.q);
  }
  useEffect(() => {
    if (searchText === filters.q) return;
    const timer = window.setTimeout(() => setFilter("q", searchText.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [searchText, filters.q, setFilter]);

  /* ─── ?open=<id> shows a file's details, loaded or not ─── */
  const needsFetch = Boolean(openId && !localOpen && (showGrid || !loading) && fetched?.id !== openId);
  useEffect(() => {
    if (!needsFetch || !openId) return;
    let alive = true;
    void fetchItem(kind, openId).then((found) => {
      if (!alive) return;
      if (found) setFetched(found);
      else {
        toast.error(`That ${spec.noun} is no longer in the library.`);
        setOpen(null);
      }
    });
    return () => {
      alive = false;
    };
  }, [needsFetch, openId, kind, setOpen, spec.noun]);

  /* ─── ?preview=<id> opens the viewer, loaded or not ─── */
  const needsPreviewFetch = Boolean(previewId && !localPreview && (showGrid || !loading) && fetchedPreview?.id !== previewId);
  useEffect(() => {
    if (!needsPreviewFetch || !previewId) return;
    let alive = true;
    void fetchItem(kind, previewId).then((found) => {
      if (!alive) return;
      if (found) setFetchedPreview(found);
      else {
        toast.error(`That ${spec.noun} is no longer in the library.`);
        setPreview(null);
      }
    });
    return () => {
      alive = false;
    };
  }, [needsPreviewFetch, previewId, kind, setPreview, spec.noun]);

  /* ─── Infinite scroll ─── */
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && loadMore(), { rootMargin: "400px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  /* ─── Actions ─── */
  const download = useCallback(
    async (item: LibraryItem, mode: "open" | "download") => {
      const count = await openLibraryFile(kind, item, mode);
      mark(item.id);
      if (count !== null && count !== item.download_count) {
        patch(item.id, { download_count: count });
        setFetched((current) => (current?.id === item.id ? { ...current, download_count: count } : current));
      }
    },
    [kind, mark, patch],
  );

  const copyLink = useCallback(
    async (item: LibraryItem) => {
      const url = `${window.location.origin}${spec.href}?open=${item.id}`;
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied. It opens for signed-in members.");
      } catch {
        toast.error("Couldn't copy the link.");
      }
    },
    [spec.href],
  );

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeletingBusy(true);
    const { error: deleteError } = await supabase.from(spec.table).delete().eq("id", deleting.id);
    if (deleteError) {
      setDeletingBusy(false);
      toast.error(`Couldn't delete: ${deleteError.message}`);
      return;
    }
    for (const url of [deleting.file_url, deleting.preview_url]) {
      const location = url ? storageLocation(url) : null;
      if (location) await supabase.storage.from(location.bucket).remove([location.path]);
    }
    patch(deleting.id, null);
    if (openId === deleting.id) setOpen(null);
    setFacetVersion((value) => value + 1);
    setDeletingBusy(false);
    setDeleting(null);
    toast.success(`Deleted “${rowTitle(kind, deleting)}”.`);
  };

  const onSaved = (item: LibraryItem, created: boolean) => {
    setFacetVersion((value) => value + 1);
    if (created) {
      void reload();
      setOpen(item.id);
    } else {
      patch(item.id, item);
      setFetched((current) => (current?.id === item.id ? item : current));
    }
  };

  const onMoved = (item: LibraryItem, change: Partial<LibraryItem>) => {
    const mover = { id: profile.id, name: profile.name };
    patch(item.id, { ...change, mover });
    setFetched((current) => (current?.id === item.id ? ({ ...current, ...change, mover } as LibraryItem) : current));
    setFacetVersion((value) => value + 1);
    // In a folder, a file moved elsewhere leaves the list
    if (folders && filters.course && (change.course_code !== filters.course || (change.folder_id ?? null) !== (filters.folder ?? null))) void reload();
  };

  const folderName = (item: LibraryItem) => {
    if (!item.folder_id) return null;
    return tree?.courses.find((course) => course.code === item.course_code)?.folders.find((folder) => folder.id === item.folder_id)?.name ?? null;
  };

  const addCourse = (course: Course) => setCourses((current) => [...current, course].sort((a, b) => a.code.localeCompare(b.code)));
  const canManage = (item: LibraryItem) => item.uploaded_by === profile.id || profile.role === "admin";

  /* ─── Filter options ─── */
  const semesterTabs = useMemo(() => {
    const set = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8, ...facets.semesters]);
    if (filters.semester) set.add(filters.semester);
    return [...set].sort((a, b) => a - b);
  }, [facets.semesters, filters.semester]);

  const courseOptions = useMemo(() => {
    const list = facets.courses.length ? facets.courses : courses;
    const options = list.map((course) => ({
      value: course.code,
      label: course.name && course.name !== course.code ? `${course.code} ${course.name}` : course.code,
      group: filters.semester ? (course.semester === filters.semester ? `Semester ${filters.semester}` : "Other courses") : undefined,
      rank: filters.semester && course.semester === filters.semester ? 0 : 1,
    }));
    if (filters.course && !options.some((option) => option.value === filters.course)) options.push({ value: filters.course, label: filters.course, group: undefined, rank: 0 });
    return options.sort((a, b) => a.rank - b.rank || a.value.localeCompare(b.value));
  }, [facets.courses, courses, filters.semester, filters.course]);

  const typeOptions =
    kind === "paper" ? EXAM_TYPES.map((type) => ({ value: type as string, label: type })) : NOTE_CATEGORIES.map((type) => ({ value: type as string, label: categoryLabel(type) }));
  const yearOptions = facets.years.map((year) => ({ value: year, label: String(year) }));
  const sortLabel = SORTS[kind].find((option) => option.value === filters.sort)?.label ?? "Sort";

  const showEmptyLibrary = !loading && !error && items.length === 0 && activeCount === 0;
  const showNoMatch = !loading && !error && items.length === 0 && activeCount > 0;

  return (
    <div>
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-h1">{spec.title}</h1>
          <p className="mt-1.5 max-w-2xl text-[15px] text-[var(--muted)]">{copy.lead}</p>
        </div>
        <div className="flex items-center gap-2">
          <QuotaMeter />
          <Button onClick={() => setContributeOpen(true)} size="lg">
            <Plus size={18} strokeWidth={2.2} /> {copy.action}
          </Button>
        </div>
      </header>

      {/* Search */}
      <div className="relative mt-6">
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
        <input
          type="search"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          placeholder={copy.search}
          aria-label={`Search ${spec.title}`}
          className="h-12 w-full rounded-[var(--radius-control)] bg-[var(--surface)] pl-11 pr-12 text-[15px] text-[var(--text)] outline-none transition-[background-color,box-shadow] duration-[var(--t-hover)] placeholder:text-[var(--faint)] hover:bg-[var(--hover)] focus:bg-[var(--ground)] focus:shadow-[0_0_0_1px_var(--control),var(--elev-md)] [&::-webkit-search-cancel-button]:hidden"
        />
        {searchText ? (
          <button
            type="button"
            onClick={() => {
              setSearchText("");
              setFilter("q", "");
            }}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]"
          >
            <X size={17} />
          </button>
        ) : null}
      </div>

      {/* Semester strip */}
      <div role="tablist" aria-label="Semester" className="scrollbar-hide -mx-1 mt-4 flex gap-1 overflow-x-auto px-1 pb-1">
        {[null, ...semesterTabs].map((semester) => {
          const on = filters.semester === semester;
          return (
            <button
              key={semester ?? "all"}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => {
                setFilter("semester", semester);
              }}
              className={cn(
                "pressable relative h-9 shrink-0 rounded-[var(--radius-control)] px-4 text-sm",
                on ? "bg-[var(--text)] font-medium text-[var(--ground)]" : "text-[var(--text)] hover:bg-[var(--hover)]",
              )}
            >
              {semester === null ? "All semesters" : `Sem ${semester}`}
              {semester !== null && semester === mySemester ? (
                <span aria-label="(your semester)" title="Your semester" className={cn("absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full", on ? "bg-[var(--ground)]" : "bg-[var(--accent)]")} />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Filters and sort */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <FilterChip label="Course" value={filters.course} options={courseOptions} onChange={(value) => setFilter("course", value)} allLabel="All courses" />
        {kind === "paper" ? <FilterChip label="Year" value={filters.year} options={yearOptions} onChange={(value) => setFilter("year", value)} allLabel="Any year" /> : null}
        <FilterChip label={kind === "paper" ? "Exam" : "Type"} value={filters.type} options={typeOptions} onChange={(value) => setFilter("type", value)} allLabel={kind === "paper" ? "Any exam" : "Any type"} />
        <button
          type="button"
          aria-pressed={filters.mine}
          onClick={() => setFilter("mine", !filters.mine)}
          className={cn(
            "pressable inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-sm)] px-3 text-sm",
            filters.mine ? "bg-[var(--active)] font-medium text-[var(--active-ink)]" : "text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)] hover:bg-[var(--hover)]",
          )}
        >
          <UserRound size={15} /> My uploads
        </button>
        <div role="radiogroup" aria-label="Layout" className="inline-flex h-9 items-center rounded-[var(--radius-sm)] p-0.5 shadow-[inset_0_0_0_1px_var(--control)]">
          {(
            [
              { value: "list", label: "List", icon: List },
              { value: "folders", label: "Folders", icon: FolderTree },
            ] as const
          ).map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={filters.layout === value}
              onClick={() => setFilter("layout", value)}
              title={`${label} view`}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-[calc(var(--radius-sm)-2px)] px-2.5 text-sm",
                filters.layout === value ? "bg-[var(--active)] font-medium text-[var(--active-ink)]" : "text-[var(--muted)] hover:text-[var(--text)]",
              )}
            >
              <Icon size={15} /> <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
        {activeCount > 0 ? (
          <button type="button" onClick={clearFilters} className="h-9 rounded-[var(--radius-sm)] px-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--pill-accent-bg)]">
            Clear all
          </button>
        ) : null}

        <Popover
          align="end"
          className="ml-auto"
          label="Sort"
          trigger={({ open, toggle }) => (
            <button
              type="button"
              data-popover-trigger
              onClick={toggle}
              aria-haspopup="menu"
              aria-expanded={open}
              className="pressable inline-flex h-9 items-center gap-2 rounded-[var(--radius-sm)] px-3 text-sm text-[var(--text)] hover:bg-[var(--hover)]"
            >
              <ArrowDownUp size={15} className="text-[var(--muted)]" />
              <span className="hidden sm:inline">{sortLabel}</span>
              <span className="sm:hidden">Sort</span>
            </button>
          )}
        >
          {(close) =>
            SORTS[kind].map((option) => (
              <MenuItem
                key={option.value}
                selected={filters.sort === option.value}
                onSelect={() => {
                  setFilter("sort", option.value);
                  close();
                }}
              >
                {option.label}
              </MenuItem>
            ))
          }
        </Popover>
      </div>

      {/* Folders */}
      {folders ? (
        <div className="mt-5">
          {showGrid ? (
            <FolderGrid tree={tree} error={treeError} semester={filters.semester} onOpen={(course) => goTo(course)} />
          ) : filters.course && !filters.q.trim() ? (
            <CourseBar
              kind={kind}
              tree={tree}
              courseCode={filters.course}
              folderId={filters.folder}
              profile={profile}
              onGo={(course, folder = null) => goTo(course, folder)}
              onChanged={() => {
                setFacetVersion((value) => value + 1);
                void reload();
              }}
            />
          ) : null}
        </div>
      ) : null}

      {/* Results */}
      <section aria-label="Results" className={cn("mt-5", showGrid && "hidden")}>
        <p className="mb-1 h-5 px-3 text-xs text-[var(--muted)] tabular" aria-live="polite">
          {loading ? "" : total !== null ? countLabel(total, kind) : ""}
        </p>

        {error ? (
          <div role="alert" className="rounded-[var(--radius-inner)] bg-[var(--pill-negative-bg)] px-4 py-3 text-sm text-[var(--pill-negative-ink)]">
            Couldn&apos;t load the {spec.nounPlural}: {error}{" "}
            <button type="button" onClick={() => void reload()} className="font-medium underline">
              Try again
            </button>
          </div>
        ) : null}

        {showEmptyLibrary && !(folders && filters.course) ? (
          <div className="flex flex-col items-center rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] px-6 py-16 text-center">
            <p className="text-h2">{copy.empty}</p>
            <p className="mt-1 text-sm text-[var(--muted)]">Everything here is shared by students in the department.</p>
            <Button className="mt-5" onClick={() => setContributeOpen(true)}>
              <Plus size={17} /> {copy.emptyAction}
            </Button>
          </div>
        ) : null}

        {folders && filters.course && !loading && !error && items.length === 0 && !filters.q.trim() ? (
          <p className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] px-6 py-10 text-center text-sm text-[var(--muted)]">
            {filters.course === UNFILED
              ? "Nothing is waiting to be filed."
              : filters.folder
                ? "This folder is empty. Use Move on any file to put it here."
                : "No loose files here. Open a folder above, or move files into this course."}
          </p>
        ) : null}

        {showNoMatch && !(folders && filters.course && !filters.q.trim()) ? (
          <div className="flex flex-col items-center rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] px-6 py-14 text-center">
            <p className="text-h2">Nothing matches</p>
            <p className="mt-1 max-w-sm text-sm text-[var(--muted)]">Try another semester or course, or clear the filters. If you have this {spec.noun}, add it.</p>
            <div className="mt-5 flex gap-2">
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
              <Button onClick={() => setContributeOpen(true)}>
                <Plus size={17} /> {copy.action}
              </Button>
            </div>
          </div>
        ) : null}

        {loading || items.length ? (
          <div role="table" aria-label={spec.title} aria-busy={loading}>
            <LibraryHeaderRow kind={kind} />
            <div role="rowgroup" className={cn("mt-1 space-y-0.5", !loading && "stagger")}>
              {loading
                ? Array.from({ length: 6 }, (_, index) => <FileRowSkeleton key={index} />)
                : items.map((item) => (
                    <FileRow
                      key={item.id}
                      kind={kind}
                      item={item}
                      selected={openItem?.id === item.id}
                      downloaded={downloaded.has(item.id)}
                      canManage={canManage(item)}
                      actions={{
                        onOpen: (target) => setOpen(target.id),
                        onPreview: (target) => setPreview(target.id),
                        onMove: setMoving,
                        onDownload: download,
                        onCopyLink: copyLink,
                        onEdit: setEditing,
                        onDelete: setDeleting,
                      }}
                    />
                  ))}
            </div>
          </div>
        ) : null}

        <div ref={sentinelRef} aria-hidden="true" />
        {loadingMore ? (
          <div className="mt-1 space-y-0.5">
            <FileRowSkeleton />
            <FileRowSkeleton />
          </div>
        ) : null}
        {!loading && !hasMore && items.length > 12 ? <p className="py-6 text-center text-xs text-[var(--faint)]">That&apos;s everything.</p> : null}
      </section>

      {openItem ? (
        <DetailsPanel
          kind={kind}
          item={openItem}
          courses={courses}
          canManage={canManage(openItem)}
          downloaded={downloaded.has(openItem.id)}
          onClose={() => setOpen(null)}
          onDownload={download}
          onCopyLink={copyLink}
          onEdit={setEditing}
          onDelete={setDeleting}
          onOpenItem={(target) => setOpen(target.id)}
          onPreview={(target) => setPreview(target.id)}
          onMove={setMoving}
          folderName={folderName(openItem)}
        />
      ) : null}

      {previewItem ? <FileViewer kind={kind} item={previewItem} onClose={() => setPreview(null)} onDownload={download} /> : null}

      {moving ? (
        <MoveDialog
          kind={kind}
          item={moving}
          courses={courses}
          onCourseAdded={addCourse}
          onClose={() => setMoving(null)}
          onMoved={(change) => onMoved(moving, change)}
        />
      ) : null}

      <ContributeDialog
        key={editing ? `edit-${editing.id}` : contributeOpen ? "new" : "closed"}
        kind={kind}
        open={contributeOpen || Boolean(editing)}
        onClose={() => {
          setContributeOpen(false);
          setEditing(null);
        }}
        profile={profile}
        courses={courses}
        onCourseAdded={addCourse}
        item={editing}
        onSaved={onSaved}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        loading={deletingBusy}
        title={`Delete this ${spec.noun}?`}
        description={
          deleting
            ? `“${rowTitle(kind, deleting)}” and its file will be removed for everyone${deleting.uploaded_by !== profile.id ? ", and the uploader will be told" : ""}. This can't be undone.`
            : ""
        }
        confirmLabel="Delete"
      />
    </div>
  );
}
