"use client";

/**
 * Past Papers filters: the search pill, the active-filter chips, the checkbox groups whose
 * counts follow the papers in view, the subjects list (each row's fill is its bar), Trending,
 * and the bottom sheet that holds the same filters below the 3 + 9 split.
 */

import { useId } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Feedback";
import { Modal } from "@/components/ui/Modal";
import { Panel, RowCard } from "@/components/ui/Kit";
import { cn } from "@/lib/utils";
import {
  downloadsLabel,
  paperTitle,
  papersLabel,
  semesterLabel,
  subjectShort,
  type FacetGroup,
  type FilterKey,
  type Filters,
  type PaperRow,
  type SubjectRow,
} from "./lib";

/* ═══ Search pill ═══════════════════════════════════════════════════════════ */

export function SearchPill({ value, onChange, className }: { value: string; onChange: (value: string) => void; className?: string }) {
  const id = useId();
  return (
    <div role="search" className={cn("relative min-w-0", className)}>
      <label htmlFor={id} className="sr-only">
        Search papers
      </label>
      <Search size={16} strokeWidth={1.5} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            onChange("");
          }
        }}
        placeholder="Search by subject, course code or faculty"
        autoComplete="off"
        spellCheck={false}
        className="block h-11 w-full appearance-none rounded-full border-[3px] border-transparent bg-[var(--ground)] bg-clip-padding pl-10 pr-11 text-sm text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)] outline-none transition-[box-shadow] duration-[var(--t-ui)] ease-[var(--ease-out)] placeholder:text-[var(--faint)] hover:shadow-[inset_0_0_0_1px_var(--control-strong)] focus:shadow-[inset_0_0_0_2px_var(--text)] [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value ? (
        <IconButton size="sm" aria-label="Clear search" onClick={() => onChange("")} className="absolute right-0 top-0">
          <X size={16} strokeWidth={1.5} />
        </IconButton>
      ) : null}
    </div>
  );
}

/** The Filters button that opens the sheet below the 3 + 9 split. */
export function FiltersButton({
  count,
  expanded,
  onClick,
  disabled,
  className,
}: {
  count: number;
  expanded: boolean;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Button variant="secondary" onClick={onClick} aria-haspopup="dialog" aria-expanded={expanded} disabled={disabled} className={className}>
      <SlidersHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />
      Filters
      {count ? <span className="tabular text-[var(--muted)]">{count}</span> : null}
    </Button>
  );
}

/* ═══ Active filter chips ═══════════════════════════════════════════════════ */

export function chipLabel(key: FilterKey, value: string) {
  if (key === "semesters") return semesterLabel(value);
  if (key === "subjects") return subjectShort(value);
  return value;
}

export function ActiveChips({ filters, onRemove, onClear }: { filters: Filters; onRemove: (key: FilterKey, value: string) => void; onClear: () => void }) {
  const chips = (Object.keys(filters) as FilterKey[]).flatMap((key) => filters[key].map((value) => ({ key, value, label: chipLabel(key, value) })));
  if (!chips.length) return null;
  return (
    <div className="scrollbar-hide -mx-1 mt-1 flex items-center gap-0.5 overflow-x-auto px-1 py-1 sm:flex-wrap sm:overflow-visible" aria-label="Active filters" role="group">
      {chips.map((chip) => (
        <button
          key={`${chip.key}-${chip.value}`}
          type="button"
          className="chip text-[var(--text)]"
          aria-label={`Remove filter ${chip.label}`}
          onClick={() => onRemove(chip.key, chip.value)}
        >
          {chip.label}
          <X size={14} strokeWidth={1.5} aria-hidden="true" className="text-[var(--muted)]" />
        </button>
      ))}
      <button type="button" className="text-link shrink-0 px-2 text-sm" onClick={onClear}>
        Clear all
      </button>
    </div>
  );
}

/* ═══ Checkbox groups ═══════════════════════════════════════════════════════ */

export function FilterGroups({ groups, filters, onToggle }: { groups: FacetGroup[]; filters: Filters; onToggle: (key: FilterKey, value: string) => void }) {
  return (
    <div className="flex flex-col gap-[22px]">
      {groups.map((group) => (
        <fieldset key={group.key} className="min-w-0">
          <legend className="mb-1 text-xs text-[var(--muted)]">{group.label}</legend>
          <ul>
            {group.options.map((option) => {
              const checked = filters[group.key].includes(option.value);
              const disabled = !checked && option.count === 0;
              return (
                <li key={option.value}>
                  <label
                    className={cn(
                      "-mx-2 flex h-[34px] items-center gap-3 rounded-[var(--radius-sm)] px-2 text-sm text-[var(--text)] transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)]",
                      disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-[var(--hover)]",
                    )}
                  >
                    <input type="checkbox" checked={checked} disabled={disabled} aria-disabled={disabled || undefined} onChange={() => onToggle(group.key, option.value)} />
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    <span className="tabular text-xs text-[var(--muted)]">{option.count}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}
    </div>
  );
}

export function FilterGroupsSkeleton() {
  return (
    <div className="flex flex-col gap-[22px]" aria-hidden="true">
      {[2, 3, 4].map((rows, group) => (
        <div key={group}>
          <Skeleton className="mb-2 h-3 w-16" />
          {Array.from({ length: rows }, (_, index) => (
            <div key={index} className="flex h-[34px] items-center gap-3">
              <Skeleton className="h-[18px] w-[18px] shrink-0" />
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="ml-auto h-3 w-4" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/* ═══ Subjects: a ranked list where each row's fill is its bar ══════════════ */

export function SubjectBars({ rows, selected, onToggle }: { rows: SubjectRow[]; selected: string[]; onToggle: (subject: string) => void }) {
  const max = Math.max(1, ...rows.map((row) => row.downloads));
  if (!rows.length) return <p className="text-sm text-[var(--muted)]">No subjects in view.</p>;
  return (
    <ul className="flex flex-col">
      {rows.map((row) => {
        const on = selected.includes(row.subject);
        return (
          <li key={row.subject}>
            <button
              type="button"
              aria-pressed={on}
              aria-label={`${subjectShort(row.subject)} ${downloadsLabel(row.downloads)}, ${papersLabel(row.papers)}`}
              onClick={() => onToggle(row.subject)}
              className="group flex min-h-11 w-full items-stretch rounded-[var(--radius-sm)] py-1 text-left transition-transform duration-[var(--t-ui)] ease-[var(--ease-out)] active:scale-[0.985]"
            >
              <span
                className={cn(
                  "relative isolate flex min-w-0 flex-1 items-center justify-between gap-3 overflow-hidden rounded-[var(--radius-sm)] px-3 text-sm text-[var(--text)] transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)]",
                  on ? "bg-[var(--active)] font-medium" : "group-hover:bg-[var(--hover)]",
                )}
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 -z-10 rounded-[var(--radius-sm)] bg-[color-mix(in_srgb,var(--chart-3)_24%,transparent)] transition-[width] duration-[var(--t-ui)] ease-[var(--ease-out)]"
                  style={{ width: row.downloads > 0 ? `${(row.downloads / max) * 100}%` : 0 }}
                />
                <span className="min-w-0 truncate">{subjectShort(row.subject)}</span>
                <span className="tabular font-normal">{row.downloads}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function SubjectBarsSkeleton() {
  return (
    <div className="flex flex-col" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((index) => (
        <div key={index} className="flex min-h-11 py-1">
          <Skeleton className="flex-1" />
        </div>
      ))}
    </div>
  );
}

/* ═══ Trending ══════════════════════════════════════════════════════════════ */

export function TrendingList({
  papers,
  selectedId,
  onOpen,
  className,
  itemClassName,
}: {
  papers: PaperRow[];
  selectedId: string | null;
  onOpen: (paper: PaperRow) => void;
  className?: string;
  itemClassName?: string;
}) {
  return (
    <ul className={className ?? "grid gap-2"}>
      {papers.map((paper) => (
        <li key={paper.id} className={cn("min-w-0", itemClassName)}>
          <RowCard
            onClick={() => onOpen(paper)}
            selected={selectedId === paper.id || undefined}
            title={paperTitle(paper)}
            meta={<span className="tabular">{downloadsLabel(paper.download_count ?? 0)}</span>}
            ariaLabel={`Preview ${paperTitle(paper)}, ${downloadsLabel(paper.download_count ?? 0)}`}
          />
        </li>
      ))}
    </ul>
  );
}

export function TrendingSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("grid gap-2", className)} aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <div key={index} className="row-card flex-col items-start justify-center gap-2">
          <Skeleton className="h-3.5 w-40 max-w-full" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  );
}

/** A rail block that could not load: its frame and title stay, with one quiet sentence. */
export function RailError() {
  return <p className="text-sm text-[var(--muted)]">Couldn&apos;t load papers.</p>;
}

/* ═══ The rail: filters, subjects and trending in 3 columns ═════════════════ */

export function FilterRail({
  state,
  groups,
  filters,
  subjects,
  subjectTotal,
  trending,
  selectedId,
  onToggle,
  onClear,
  onOpen,
}: {
  state: "loading" | "error" | "ready";
  groups: FacetGroup[];
  filters: Filters;
  subjects: SubjectRow[];
  subjectTotal: number;
  trending: PaperRow[];
  selectedId: string | null;
  onToggle: (key: FilterKey, value: string) => void;
  onClear: () => void;
  onOpen: (paper: PaperRow) => void;
}) {
  const filtersId = useId();
  const subjectsId = useId();
  const trendingId = useId();
  const anyActive = Object.values(filters).some((values) => values.length > 0);
  return (
    <div className="flex flex-col gap-4">
      <Panel
        title="Filters"
        titleId={filtersId}
        action={
          anyActive && state === "ready" ? (
            <button type="button" className="text-link -my-2.5 text-sm" onClick={onClear}>
              Clear filters
            </button>
          ) : null
        }
      >
        {state === "loading" ? <FilterGroupsSkeleton /> : state === "error" ? <RailError /> : <FilterGroups groups={groups} filters={filters} onToggle={onToggle} />}
      </Panel>
      <Panel title="Subjects" titleId={subjectsId} meta={state === "ready" ? <span className="tabular">{downloadsLabel(subjectTotal)}</span> : undefined}>
        {state === "loading" ? (
          <SubjectBarsSkeleton />
        ) : state === "error" ? (
          <RailError />
        ) : (
          <SubjectBars rows={subjects} selected={filters.subjects} onToggle={(subject) => onToggle("subjects", subject)} />
        )}
      </Panel>
      <Panel title="Trending" titleId={trendingId}>
        {state === "loading" ? (
          <TrendingSkeleton />
        ) : state === "error" ? (
          <RailError />
        ) : trending.length ? (
          <TrendingList papers={trending} selectedId={selectedId} onOpen={onOpen} />
        ) : (
          <p className="text-sm text-[var(--muted)]">No papers yet.</p>
        )}
      </Panel>
    </div>
  );
}

/* ═══ The Filters sheet (below the 3 + 9 split) ═════════════════════════════ */

export function FiltersSheet({
  open,
  onClose,
  groups,
  filters,
  subjects,
  shown,
  onToggle,
  onClear,
}: {
  open: boolean;
  onClose: () => void;
  groups: FacetGroup[];
  filters: Filters;
  subjects: SubjectRow[];
  shown: number;
  onToggle: (key: FilterKey, value: string) => void;
  onClear: () => void;
}) {
  const anyActive = Object.values(filters).some((values) => values.length > 0);
  return (
    <Modal open={open} onClose={onClose} title="Filters" sheet maxWidth="md">
      <FilterGroups groups={groups} filters={filters} onToggle={onToggle} />
      <div className="mt-[22px]">
        <h3 className="mb-1 text-xs font-normal text-[var(--muted)]">Subjects</h3>
        <SubjectBars rows={subjects} selected={filters.subjects} onToggle={(subject) => onToggle("subjects", subject)} />
      </div>
      <div className="sticky bottom-0 -mx-5 -mb-5 mt-5 flex items-center justify-between gap-3 bg-[var(--overlay)] px-5 pb-5 pt-3">
        <Button variant="text" onClick={onClear} disabled={!anyActive}>
          Clear all
        </Button>
        <Button variant="primary" onClick={onClose}>
          Show {papersLabel(shown)}
        </Button>
      </div>
    </Modal>
  );
}
