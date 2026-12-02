"use client";

/**
 * Past Papers: find a paper by subject, course code or faculty, narrow it by year, semester,
 * exam type and subject, and open, star or download it. Below 896px of content the 3-column
 * rail folds into a Filters sheet and Trending moves above the results.
 */

import { useEffect, useId, useMemo, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorBlock, LockedScreen, Skeleton } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { useNewIntent } from "@/lib/intent";
import { supabase } from "@/lib/supabase";
import { clockTime } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { ContributeDialog, EditPaperDialog, PaperPreview, ReplaceFileDialog } from "./dialogs";
import { ActiveChips, FilterRail, FiltersButton, FiltersSheet, SearchPill, TrendingList, TrendingSkeleton } from "./Filters";
import { PaperRowCard, PaperRowsSkeleton, useRowMoves } from "./PaperList";
import {
  NO_FILTERS,
  PAGE_SIZE,
  SORT_OPTIONS,
  activeFilterCount,
  describeNewest,
  displayQuery,
  downloadsLabel,
  facetGroups,
  matchesFilters,
  matchesQuery,
  paperShortName,
  papersLabel,
  sortPapers,
  subjectRows,
  trendingPapers,
  type FilterKey,
  type Filters,
  type PaperRow,
  type SortKey,
} from "./lib";

type Status = "active" | "deleted";

/** One page of papers, newest first. Admins also see deleted papers so they can restore them. */
async function fetchPapers(from: number, isAdmin: boolean): Promise<{ rows: PaperRow[]; error: string | null }> {
  let query = supabase.from("exam_papers").select("*, uploader:profiles!uploaded_by(name)");
  if (!isAdmin) query = query.neq("status", "deleted");
  const { data, error } = await query.order("created_at", { ascending: false }).range(from, from + PAGE_SIZE - 1);
  if (error) return { rows: [], error: error.message };
  const rows = (Array.isArray(data) ? data : []) as Array<PaperRow & { uploader?: { name?: string | null } | null }>;
  return { rows: rows.map(({ uploader, ...paper }) => ({ ...paper, uploader_name: uploader?.name ?? null })), error: null };
}

/**
 * Papers whose subject, course code or faculty contain the text, from the server. Used while
 * the archive is bigger than the loaded page, so a search still reaches every paper.
 */
async function searchPapers(text: string, isAdmin: boolean): Promise<PaperRow[]> {
  // PostgREST's or() syntax treats commas, brackets and wildcards as structure
  const needle = text.replace(/[,()%*\\"]/g, " ").replace(/\s+/g, " ").trim();
  if (!needle) return [];
  let query = supabase
    .from("exam_papers")
    .select("*, uploader:profiles!uploaded_by(name)")
    .or(`subject.ilike.%${needle}%,course_code.ilike.%${needle}%,faculty.ilike.%${needle}%`);
  if (!isAdmin) query = query.neq("status", "deleted");
  const { data, error } = await query.order("created_at", { ascending: false }).range(0, PAGE_SIZE - 1);
  if (error || !Array.isArray(data)) return [];
  return (data as Array<PaperRow & { uploader?: { name?: string | null } | null }>).map(({ uploader, ...paper }) => ({
    ...paper,
    uploader_name: uploader?.name ?? null,
  }));
}

async function setPaperStatus(id: string, status: Status) {
  const { error } = await supabase.from("exam_papers").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
  return error;
}

/** A shared link (?q=CY1020 End Sem 2025) opens the view already searched. */
function initialQuery() {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("q") ?? "";
}

export default function PastPapersPage() {
  const { profile } = useAuth();
  const profileId = profile?.id ?? null;
  const isAdmin = profile?.role === "admin";
  const isActive = profile?.status === "active";

  /* ─── Rows ─────────────────────────────────────────────────────────────── */
  const [papers, setPapers] = useState<PaperRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  /** How far into the newest-first list the pages reach; search matches added beside them don't count. */
  const [pagedCount, setPagedCount] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [load, setLoad] = useState<{ key: number; error: string | null; at: Date | null }>({ key: -1, error: null, at: null });
  const [starred, setStarred] = useState<Set<string>>(() => new Set());

  /* ─── View state ───────────────────────────────────────────────────────── */
  const [query, setQuery] = useState(initialQuery);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<SortKey>("course");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [contributeOpen, setContributeOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [editing, setEditing] = useState<PaperRow | null>(null);
  const [replacing, setReplacing] = useState<PaperRow | null>(null);
  const [deleting, setDeleting] = useState<PaperRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [arrivedId, setArrivedId] = useState<string | null>(null);
  const papersHeadingId = useId();
  const listRef = useRowMoves<HTMLUListElement>();
  const trendingHeadingId = useId();

  useNewIntent(() => setContributeOpen(true));

  useEffect(() => {
    if (!profileId || !isActive) return;
    let cancelled = false;
    void (async () => {
      const result = await fetchPapers(0, isAdmin);
      if (cancelled) return;
      if (result.error) {
        setLoad((previous) => ({ key: reloadKey, error: result.error, at: previous.at }));
        return;
      }
      setPapers(result.rows);
      setPagedCount(result.rows.length);
      setHasMore(result.rows.length === PAGE_SIZE);
      setLoad({ key: reloadKey, error: null, at: new Date() });
    })();
    return () => {
      cancelled = true;
    };
  }, [profileId, isActive, isAdmin, reloadKey]);

  useEffect(() => {
    if (!profileId || !isActive) return;
    let cancelled = false;
    void (async () => {
      const { data } = await supabase.from("stars").select("paper_id").eq("user_id", profileId).not("paper_id", "is", null);
      if (cancelled) return;
      setStarred(new Set(((data ?? []) as Array<{ paper_id: string | null }>).map((row) => String(row.paper_id))));
    })();
    return () => {
      cancelled = true;
    };
  }, [profileId, isActive]);

  // While more papers exist than one page holds, a search also asks the server and adds its matches
  useEffect(() => {
    const text = query.trim();
    if (!profileId || !isActive || !hasMore || !text) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        const rows = await searchPapers(text, isAdmin);
        if (cancelled || !rows.length) return;
        setPapers((current) => {
          const known = new Set(current.map((paper) => paper.id));
          const extra = rows.filter((paper) => !known.has(paper.id));
          return extra.length ? [...current, ...extra] : current;
        });
      })();
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, hasMore, profileId, isActive, isAdmin]);

  /* ─── Everything on screen is computed from the loaded rows ────────────── */
  const searched = useMemo(() => papers.filter((paper) => matchesQuery(paper, query)), [papers, query]);
  const visible = useMemo(() => sortPapers(searched.filter((paper) => matchesFilters(paper, filters)), sort), [searched, filters, sort]);
  const groups = useMemo(() => facetGroups(papers, searched, filters), [papers, searched, filters]);
  const subjects = useMemo(() => subjectRows(searched, filters), [searched, filters]);
  const subjectTotal = subjects.reduce((total, row) => total + row.downloads, 0);
  const trending = useMemo(() => trendingPapers(papers), [papers]);
  const visibleDownloads = visible.reduce((total, paper) => total + (paper.download_count ?? 0), 0);
  const previewPaper = previewId ? (papers.find((paper) => paper.id === previewId) ?? null) : null;

  const hasData = load.at !== null;
  const pending = load.key !== reloadKey;
  const failed = !pending && Boolean(load.error);
  const state: "loading" | "error" | "ready" = !profile || (!hasData && !failed) ? "loading" : !hasData ? "error" : "ready";
  const filterCount = activeFilterCount(filters);
  const narrowed = filterCount > 0 || query.trim().length > 0;

  /* ─── Actions ──────────────────────────────────────────────────────────── */
  const reload = () => setReloadKey((key) => key + 1);

  const toggleFilter = (key: FilterKey, value: string) =>
    setFilters((current) => ({
      ...current,
      [key]: current[key].includes(value) ? current[key].filter((item) => item !== value) : [...current[key], value],
    }));
  const clearFilters = () => setFilters(NO_FILTERS);

  const setDownloads = (id: string, count: number) =>
    setPapers((current) => current.map((paper) => (paper.id === id ? { ...paper, download_count: count } : paper)));

  const download = async (paper: PaperRow) => {
    if (paper.status === "deleted") return;
    window.open(paper.file_url, "_blank", "noopener,noreferrer");
    setDownloads(paper.id, (paper.download_count ?? 0) + 1);
    // Atomic server-side increment, so concurrent downloads never lose a count
    const { data: count } = await supabase.rpc("increment_download_count", { p_table: "exam_papers", p_id: paper.id });
    if (typeof count === "number") setDownloads(paper.id, count);
  };

  const toggleStar = async (paper: PaperRow) => {
    if (!profileId) return;
    const on = starred.has(paper.id);
    const flip = (add: boolean) =>
      setStarred((current) => {
        const next = new Set(current);
        if (add) next.add(paper.id);
        else next.delete(paper.id);
        return next;
      });
    flip(!on);
    const { error } = on
      ? await supabase.from("stars").delete().eq("user_id", profileId).eq("paper_id", paper.id)
      : await supabase.from("stars").insert({ user_id: profileId, paper_id: paper.id });
    if (error) {
      flip(on);
      toast.error(on ? "Couldn't remove the star." : "Couldn't star the paper.", { description: error.message });
    }
  };

  const copyLink = async (paper: PaperRow) => {
    const target = paper.course_code ? `${paper.course_code} ${paper.exam_type} ${paper.year}` : paper.subject;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/archive?q=${encodeURIComponent(target)}`);
      toast("Link copied.");
    } catch {
      toast.error("Couldn't copy the link.");
    }
  };

  const markStatus = (id: string, status: Status) =>
    setPapers((current) =>
      status === "deleted" && !isAdmin
        ? current.filter((paper) => paper.id !== id)
        : current.map((paper) => (paper.id === id ? { ...paper, status } : paper)),
    );

  const restore = async (id: string, name: string, announce = true) => {
    const error = await setPaperStatus(id, "active");
    if (error) {
      toast.error(`Couldn't restore ${name}.`, { description: error.message });
      return;
    }
    markStatus(id, "active");
    reload();
    if (announce) toast(`Restored ${name}.`);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const { id } = deleting;
    const name = paperShortName(deleting);
    setDeleteBusy(true);
    const error = await setPaperStatus(id, "deleted");
    setDeleteBusy(false);
    if (error) {
      toast.error(`Couldn't delete ${name}.`, { description: error.message });
      return;
    }
    setDeleting(null);
    markStatus(id, "deleted");
    reload();
    toast(`Deleted ${name}.`, { duration: 5000, action: { label: "Undo", onClick: () => void restore(id, name, false) } });
  };

  const contributed = ({ id, name }: { id: string | null; name: string }) => {
    reload();
    if (id) {
      setArrivedId(id);
      window.setTimeout(() => setArrivedId((current) => (current === id ? null : current)), 1000);
    }
    toast(`Contributed ${name}.`, {
      duration: 5000,
      action: id
        ? {
            label: "Undo",
            onClick: () =>
              void (async () => {
                const error = await setPaperStatus(id, "deleted");
                if (error) toast.error(`Couldn't remove ${name}.`, { description: error.message });
                else {
                  markStatus(id, "deleted");
                  reload();
                }
              })(),
          }
        : undefined,
    });
  };

  const loadMore = async () => {
    setLoadingMore(true);
    const result = await fetchPapers(pagedCount, isAdmin);
    setLoadingMore(false);
    if (result.error) {
      toast.error("Couldn't load more papers.", { description: result.error });
      return;
    }
    setPapers((current) => {
      const known = new Set(current.map((paper) => paper.id));
      return [...current, ...result.rows.filter((paper) => !known.has(paper.id))];
    });
    setPagedCount((count) => count + result.rows.length);
    setHasMore(result.rows.length === PAGE_SIZE);
  };

  /* ─── Gates ────────────────────────────────────────────────────────────── */
  if (profile && !isActive) {
    return <LockedScreen title="Past Papers" description="Past Papers opens once an admin approves your account." />;
  }

  /* ─── Pieces ───────────────────────────────────────────────────────────── */
  const finding =
    state === "loading" ? (
      <span aria-hidden="true" className="skeleton inline-block h-3.5 w-72 max-w-full animate-skeleton align-middle motion-reduce:animate-none" />
    ) : state === "ready" ? (
      describeNewest(papers)
    ) : undefined;

  const countLine = narrowed
    ? `${visible.length} of ${papersLabel(papers.length)}, ${downloadsLabel(visibleDownloads)}`
    : `${papersLabel(papers.length)}, ${downloadsLabel(visibleDownloads)}`;

  const contributeSecondary = (
    <Button variant="secondary" size="sm" onClick={() => setContributeOpen(true)}>
      Contribute a paper
    </Button>
  );

  let results: React.ReactNode;
  if (state === "loading") {
    results = <PaperRowsSkeleton />;
  } else if (state === "error") {
    results = (
      <div className="flex min-h-18 items-center rounded-[var(--radius-inner)] border border-[var(--border)] px-4">
        <ErrorBlock what="papers" lastUpdated={load.at ? clockTime(load.at) : undefined} onRetry={reload} />
      </div>
    );
  } else if (papers.length === 0) {
    results = <EmptyState title="No papers yet." action={contributeSecondary} />;
  } else if (visible.length === 0) {
    results =
      filterCount > 0 ? (
        <EmptyState
          title={query.trim() ? `No papers for ${displayQuery(query)} match these filters.` : "No papers match these filters."}
          action={
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <EmptyState title={`No papers for ${displayQuery(query)} yet.`} action={contributeSecondary} />
      );
  } else {
    results = (
      <ul ref={listRef} className="relative grid gap-2" aria-busy={pending || undefined}>
        {visible.map((paper) => (
          <PaperRowCard
            key={paper.id}
            paper={paper}
            starred={starred.has(paper.id)}
            selected={previewId === paper.id}
            arrived={arrivedId === paper.id}
            onOpen={() => setPreviewId(paper.id)}
            onStar={() => void toggleStar(paper)}
            onDownload={() => void download(paper)}
          />
        ))}
      </ul>
    );
  }

  return (
    <div>
      <PageHeader
        title="Past Papers"
        finding={finding}
        actions={
          <Button variant="primary" onClick={() => setContributeOpen(true)} disabled={!profile}>
            <Upload size={16} strokeWidth={1.5} aria-hidden="true" />
            Contribute a paper
          </Button>
        }
      />

      <div className="@container">
        <div className="grid gap-4 @4xl:grid-cols-12">
          {/* The rail: 3 columns, sticky, scrolling inside the sheet when taller than it */}
          <div className="hidden min-w-0 @4xl:col-span-3 @4xl:block">
            <div className="sticky top-6 max-h-[calc(100dvh-var(--topbar-h)-4rem)] overflow-y-auto overscroll-contain [scrollbar-width:thin]">
              <FilterRail
                state={state}
                groups={groups}
                filters={filters}
                subjects={subjects}
                subjectTotal={subjectTotal}
                trending={trending}
                selectedId={previewId}
                onToggle={toggleFilter}
                onClear={clearFilters}
                onOpen={(paper) => setPreviewId(paper.id)}
              />
            </div>
          </div>

          {/* Results: 9 columns */}
          <div className="min-w-0 @4xl:col-span-9">
            <div className="flex items-center gap-2">
              <SearchPill value={profile ? query : ""} onChange={setQuery} className="flex-1" />
              <FiltersButton count={filterCount} expanded={sheetOpen} onClick={() => setSheetOpen(true)} disabled={state !== "ready"} className="@4xl:hidden" />
            </div>
            <ActiveChips
              filters={filters}
              onRemove={toggleFilter}
              onClear={clearFilters}
            />

            {/* Below the split, Trending sits above the results as one strip */}
            <section aria-labelledby={trendingHeadingId} className="mt-4 @4xl:hidden">
              <h2 id={trendingHeadingId} className="text-h2">
                Trending
              </h2>
              {state === "loading" ? (
                <TrendingSkeleton className="mt-2 grid-cols-1 @2xl:grid-cols-3" />
              ) : state === "error" ? (
                <p className="mt-2 text-sm text-[var(--muted)]">Couldn&apos;t load papers.</p>
              ) : trending.length ? (
                <TrendingList
                  papers={trending}
                  selectedId={previewId}
                  onOpen={(paper) => setPreviewId(paper.id)}
                  className="scrollbar-hide -mx-1 mt-1 flex snap-x gap-2 overflow-x-auto px-1 py-1 @2xl:grid @2xl:grid-cols-3 @2xl:overflow-visible"
                  itemClassName="w-[78%] shrink-0 snap-start @2xl:w-auto"
                />
              ) : (
                <p className="mt-2 text-sm text-[var(--muted)]">No papers yet.</p>
              )}
            </section>

            <section aria-labelledby={papersHeadingId} className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <div className="flex min-w-0 items-baseline gap-2">
                  <h2 id={papersHeadingId} className="text-h2">
                    Papers
                  </h2>
                  {state === "ready" ? (
                    <span className="tabular truncate text-xs text-[var(--muted)]" aria-live="polite">
                      {countLine}
                    </span>
                  ) : state === "loading" ? (
                    <Skeleton className="h-3 w-32" />
                  ) : null}
                </div>
                <Select
                  aria-label="Sort papers"
                  value={sort}
                  onChange={(event) => setSort(event.target.value as SortKey)}
                  wrapperClassName="w-44"
                  disabled={state !== "ready"}
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </div>

              {failed && hasData ? (
                <ErrorBlock className="mt-2" what="papers" lastUpdated={load.at ? clockTime(load.at) : undefined} onRetry={reload} />
              ) : null}

              <div className="mt-2">{results}</div>

              {state === "ready" && hasMore ? (
                <div className="mt-4 flex justify-center">
                  <Button variant="secondary" onClick={() => void loadMore()} loading={loadingMore}>
                    Show more papers
                  </Button>
                </div>
              ) : null}
            </section>
          </div>
        </div>
      </div>

      {/* ─── Overlays ──────────────────────────────────────────────────────── */}
      <FiltersSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        groups={groups}
        filters={filters}
        subjects={subjects}
        shown={visible.length}
        onToggle={toggleFilter}
        onClear={clearFilters}
      />

      {profile ? (
        <ContributeDialog open={contributeOpen} onClose={() => setContributeOpen(false)} uploaderId={profile.id} onContributed={contributed} />
      ) : null}

      <PaperPreview
        paper={previewPaper}
        onClose={() => setPreviewId(null)}
        starred={previewPaper ? starred.has(previewPaper.id) : false}
        isOwner={Boolean(previewPaper && profileId === previewPaper.uploaded_by)}
        isAdmin={isAdmin}
        onStar={() => previewPaper && void toggleStar(previewPaper)}
        onDownload={() => previewPaper && void download(previewPaper)}
        onCopyLink={() => previewPaper && void copyLink(previewPaper)}
        onEdit={() => {
          setEditing(previewPaper);
          setPreviewId(null);
        }}
        onReplace={() => {
          setReplacing(previewPaper);
          setPreviewId(null);
        }}
        onDelete={() => {
          setDeleting(previewPaper);
          setPreviewId(null);
        }}
        onRestore={() => {
          if (previewPaper) void restore(previewPaper.id, paperShortName(previewPaper));
        }}
        onReport={() => {
          if (previewPaper) toast(`Reported ${paperShortName(previewPaper)} to the admins.`);
        }}
      />

      <EditPaperDialog
        paper={editing}
        onClose={() => setEditing(null)}
        onSaved={(name) => {
          reload();
          toast(`Saved ${name}.`);
        }}
      />

      <ReplaceFileDialog
        paper={replacing}
        onClose={() => setReplacing(null)}
        onReplaced={(message) => {
          reload();
          toast(message);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
        loading={deleteBusy}
        title={deleting ? `Delete ${paperShortName(deleting)}?` : "Delete paper?"}
        description="It leaves Past Papers for everyone. An admin can restore it."
        confirmLabel="Delete paper"
      />
    </div>
  );
}
