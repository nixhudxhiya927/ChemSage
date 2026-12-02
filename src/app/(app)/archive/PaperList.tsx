"use client";

/**
 * The papers list: 72px white row cards with 8px between them. The row opens the preview;
 * the downloads figure, the star toggle and Download sit in fixed slots on the right.
 */

import { useLayoutEffect, useRef } from "react";
import { Download, Star } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Feedback";
import { cn } from "@/lib/utils";
import { paperMeta, paperMetaCompact, paperTitle, paperTitleCompact, tileCode, type PaperRow } from "./lib";

/**
 * Rows keep their identity when a filter or the sort changes: each row that stays slides from
 * where it was to where it now is, on the shared 180ms curve. Reduced motion skips the slide.
 */
export function useRowMoves<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const list = ref.current;
    const next = new Map<string, number>();
    if (!list) {
      tops.current = next;
      return;
    }
    const root = getComputedStyle(document.documentElement);
    const duration = parseFloat(root.getPropertyValue("--t-ui")) || 0;
    const easing = root.getPropertyValue("--ease-out").trim() || "ease-out";
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const row of Array.from(list.children) as HTMLElement[]) {
      const key = row.dataset.key;
      if (!key) continue;
      next.set(key, row.offsetTop);
      const before = tops.current.get(key);
      if (!still && duration && before !== undefined && before !== row.offsetTop && typeof row.animate === "function") {
        row.animate([{ transform: `translateY(${before - row.offsetTop}px)` }, { transform: "translateY(0)" }], { duration, easing });
      }
    }
    tops.current = next;
  });
  return ref;
}

export function PaperRowCard({
  paper,
  starred,
  selected,
  arrived,
  onOpen,
  onStar,
  onDownload,
}: {
  paper: PaperRow;
  starred: boolean;
  selected: boolean;
  arrived: boolean;
  onOpen: () => void;
  onStar: () => void;
  onDownload: () => void;
}) {
  const title = paperTitle(paper);
  const deleted = paper.status === "deleted";
  const downloads = paper.download_count ?? 0;
  const [letters, digits] = tileCode(paper);

  return (
    <li
      data-interactive=""
      data-key={paper.id}
      className={cn(
        "row-card relative min-h-18 gap-3 py-1 pl-3 pr-1 sm:pl-1 sm:pr-3 [&:has([data-open]:active)]:scale-[0.985]",
        selected && "border-[var(--control-strong)] bg-[var(--active)]",
        arrived && "animate-row-in",
      )}
    >
      {/* The whole card opens the preview; the slots on the right sit above this button. */}
      <button
        type="button"
        data-open=""
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={`Preview ${title}`}
        className="absolute inset-0 rounded-[var(--radius-inner)]"
      />

      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 flex-col items-center justify-center rounded-[var(--radius-sm)] bg-[var(--pill-neutral-bg)] text-xs font-medium text-[var(--pill-neutral-ink)] tabular sm:size-16 sm:text-sm"
      >
        <span>{letters}</span>
        {digits ? <span>{digits}</span> : null}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium text-[var(--text)]">
            {/* On a phone the tile already carries the code, so line 1 drops it to keep the year in view */}
            <span className="hidden sm:inline">{title}</span>
            <span className="sm:hidden">{paperTitleCompact(paper)}</span>
          </span>
          {deleted ? <Badge variant="error">Deleted</Badge> : null}
        </span>
        <span className="block truncate text-xs text-[var(--muted)]">
          <span className="hidden sm:inline">{paperMeta(paper)}</span>
          <span className="tabular sm:hidden">{paperMetaCompact(paper)}</span>
        </span>
      </span>

      <span className="hidden w-24 shrink-0 items-baseline justify-end gap-1 sm:flex">
        <span className="tabular text-sm text-[var(--text)]">{downloads}</span>
        <span className="text-xs text-[var(--muted)]">{downloads === 1 ? "download" : "downloads"}</span>
      </span>

      <span className="relative z-[1] flex shrink-0 items-center">
        <IconButton
          aria-pressed={starred}
          aria-label={`Star ${title}`}
          onClick={onStar}
          className={starred ? "text-[var(--text)]" : undefined}
        >
          <Star size={16} strokeWidth={1.5} className={starred ? "fill-current" : undefined} />
        </IconButton>
        <Button variant="secondary" size="sm" onClick={onDownload} disabled={deleted} className="hidden sm:inline-flex" aria-label={`Download ${title}`}>
          <Download size={16} strokeWidth={1.5} aria-hidden="true" />
          Download
        </Button>
        <IconButton aria-label={`Download ${title}`} onClick={onDownload} disabled={deleted} className="sm:hidden">
          <Download size={16} strokeWidth={1.5} />
        </IconButton>
      </span>
    </li>
  );
}

/** Loading: the final layout as flat grey bars at real sizes. */
export function PaperRowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <ul className="grid gap-2" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className="row-card min-h-18 gap-3 py-1 pl-3 pr-1 sm:pl-1 sm:pr-3">
          <Skeleton className="size-10 shrink-0 rounded-[var(--radius-sm)] sm:size-16" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-52 max-w-full" />
            <Skeleton className="h-3 w-80 max-w-full" />
          </div>
          <span className="hidden w-24 shrink-0 justify-end sm:flex">
            <Skeleton className="h-3.5 w-20" />
          </span>
          <span className="flex size-11 shrink-0 items-center justify-center">
            <Skeleton className="size-9 rounded-full" />
          </span>
          <span className="hidden h-11 w-28 shrink-0 items-center sm:flex">
            <Skeleton className="h-8 w-full rounded-full" />
          </span>
          <span className="flex size-11 shrink-0 items-center justify-center sm:hidden">
            <Skeleton className="size-9 rounded-full" />
          </span>
        </li>
      ))}
    </ul>
  );
}
