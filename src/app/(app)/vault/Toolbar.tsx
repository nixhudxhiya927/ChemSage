"use client";

import { useId, useMemo, useState } from "react";
import { ChevronRight, FolderInput, Grid3x3, LayoutGrid, List, Search, SlidersHorizontal, Table2, Trash2, X } from "lucide-react";
import { courseShort } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/Avatar";
import { Button, IconButton } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { ChipGroup, Segmented } from "@/components/ui/Kit";
import { Modal } from "@/components/ui/Modal";
import { Glyph } from "./FileViews";
import { StorageMeter, hrefFor, inPageClick } from "./FolderRail";
import {
  SORT_PRESETS,
  TYPE_OPTIONS,
  VIEW_LABEL,
  VIEW_MODES,
  courseLine,
  plural,
  presetIdOf,
  sortLabel,
  type Crumb,
  type Location,
  type Sort,
  type SummaryFile,
  type TypeFilter,
  type ViewMode,
} from "./lib";

/* ═══ Breadcrumb: links, the last crumb in text ═════════════════════════════ */

export function Breadcrumb({ crumbs, onNavigate, className }: { crumbs: Crumb[]; onNavigate: (location: Location) => void; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cn("min-w-0", className)}>
      <ol className="flex min-w-0 items-center gap-1">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <li key={`${index}-${crumb.label}`} className={cn("flex min-w-0 items-center gap-1", last ? "shrink" : "shrink-[3]")}>
              {index > 0 ? <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-[var(--muted)]" /> : null}
              {last ? (
                <span aria-current="page" className="truncate text-sm font-medium text-[var(--text)]">
                  {crumb.label}
                </span>
              ) : (
                <a
                  href={hrefFor(crumb.location)}
                  onClick={(event) => inPageClick(event, () => onNavigate(crumb.location))}
                  className="text-link min-w-11 justify-start text-sm font-normal text-[var(--muted)] hover:text-[var(--text)]"
                >
                  <span className="truncate">{crumb.label}</span>
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ═══ Search: a pill with suggestions for titles, course codes and uploaders ═ */

type Suggestion =
  | { kind: "file"; id: string; file: SummaryFile }
  | { kind: "course"; id: string; code: string; count: number }
  | { kind: "person"; id: string; name: string; count: number };

function buildSuggestions(files: SummaryFile[], text: string): Suggestion[] {
  const needle = text.trim().toLowerCase();
  if (!needle) return [];
  const titles = files
    .filter((file) => file.title.toLowerCase().includes(needle))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 5)
    .map((file): Suggestion => ({ kind: "file", id: `file-${file.id}`, file }));

  const courses = new Map<string, number>();
  const people = new Map<string, number>();
  for (const file of files) {
    const code = file.course_code?.trim();
    if (code && (code.toLowerCase().includes(needle) || courseShort(code).toLowerCase().includes(needle))) {
      courses.set(code, (courses.get(code) ?? 0) + 1);
    }
    const name = file.uploader?.name?.trim();
    if (name && name.toLowerCase().includes(needle)) people.set(name, (people.get(name) ?? 0) + 1);
  }
  const courseRows = [...courses.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([code, count]): Suggestion => ({ kind: "course", id: `course-${code}`, code, count }));
  const personRows = [...people.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([name, count]): Suggestion => ({ kind: "person", id: `person-${name}`, name, count }));
  return [...titles, ...courseRows, ...personRows];
}

const GROUP_LABEL: Record<Suggestion["kind"], string> = { file: "Files", course: "Courses", person: "People" };

export function SearchBox({
  value,
  onChange,
  files,
  onPickFile,
  onPickQuery,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  files: SummaryFile[];
  onPickFile: (id: string) => void;
  onPickQuery: (text: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const suggestions = useMemo(() => buildSuggestions(files, value), [files, value]);
  const showList = open && suggestions.length > 0;

  const pick = (suggestion: Suggestion) => {
    setOpen(false);
    setActive(-1);
    if (suggestion.kind === "file") onPickFile(suggestion.file.id);
    else if (suggestion.kind === "course") onPickQuery(suggestion.code);
    else onPickQuery(suggestion.name);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && suggestions.length) {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index + 1) % suggestions.length);
    } else if (event.key === "ArrowUp" && suggestions.length) {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
    } else if (event.key === "Enter") {
      if (showList && active >= 0 && suggestions[active]) {
        event.preventDefault();
        pick(suggestions[active]);
      } else {
        setOpen(false);
      }
    } else if (event.key === "Escape") {
      if (showList) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        setActive(-1);
      } else if (value) {
        event.preventDefault();
        onChange("");
      }
    }
  };

  return (
    <div className={cn("relative min-w-0", className)}>
      <Search size={16} strokeWidth={1.5} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
      <input
        type="search"
        role="combobox"
        aria-label="Search the Vault"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={value}
        placeholder="Search titles, courses, people"
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className="block min-h-11 w-full rounded-full border-2 border-transparent bg-[var(--raised)] bg-clip-padding pl-10 pr-11 text-sm text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)] outline-none transition-[box-shadow] duration-[var(--t-ui)] ease-[var(--ease-out)] placeholder:text-[var(--faint)] hover:shadow-[inset_0_0_0_1px_var(--control-strong)] focus:shadow-[inset_0_0_0_2px_var(--text)] [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value ? (
        <IconButton size="sm" aria-label="Clear search" onClick={() => onChange("")} className="absolute right-0 top-1/2 -translate-y-1/2">
          <X size={16} strokeWidth={1.5} />
        </IconButton>
      ) : null}
      {showList ? (
        <div
          id={listId}
          role="listbox"
          aria-label="Suggestions"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-[min(26rem,60dvh)] origin-top animate-scale-in overflow-y-auto rounded-[var(--radius-inner)] bg-[var(--overlay)] py-1 shadow-[var(--elev-lg)]"
        >
          {(["file", "course", "person"] as const).map((kind) => {
            const group = suggestions.map((suggestion, index) => ({ suggestion, index })).filter((entry) => entry.suggestion.kind === kind);
            if (!group.length) return null;
            return (
              <div key={kind} role="group" aria-labelledby={`${listId}-${kind}`}>
                <p id={`${listId}-${kind}`} className="px-4 pb-1 pt-2 text-xs text-[var(--muted)]">
                  {GROUP_LABEL[kind]}
                </p>
                {group.map(({ suggestion, index }) => {
                  const selected = index === active;
                  return (
                <div
                  key={suggestion.id}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(suggestion)}
                  onMouseEnter={() => setActive(index)}
                  className={cn("flex min-h-11 cursor-pointer items-center gap-3 px-4 py-1.5", selected && "bg-[var(--hover)]")}
                >
                  {suggestion.kind === "file" ? (
                    <>
                      <Glyph />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-[var(--text)]">{suggestion.file.title}</span>
                        <span className="block truncate text-xs text-[var(--muted)]">
                          {[courseLine(suggestion.file), suggestion.file.uploader?.name].filter(Boolean).join(", ")}
                        </span>
                      </span>
                    </>
                  ) : suggestion.kind === "course" ? (
                    <>
                      <span className="min-w-0 flex-1 truncate text-sm text-[var(--text)]">{courseShort(suggestion.code)}</span>
                      <span className="tabular text-xs text-[var(--muted)]">{plural(suggestion.count, "file")}</span>
                    </>
                  ) : (
                    <>
                      <Avatar name={suggestion.name} size={24} />
                      <span className="min-w-0 flex-1 truncate text-sm text-[var(--text)]">{suggestion.name}</span>
                      <span className="tabular text-xs text-[var(--muted)]">{plural(suggestion.count, "file")}</span>
                    </>
                  )}
                </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* ═══ Type, sort and view ═══════════════════════════════════════════════════ */

const VIEW_ICON: Record<ViewMode, React.ReactNode> = {
  details: <Table2 size={16} strokeWidth={1.5} aria-hidden="true" />,
  list: <List size={16} strokeWidth={1.5} aria-hidden="true" />,
  tiles: <LayoutGrid size={16} strokeWidth={1.5} aria-hidden="true" />,
  icons: <Grid3x3 size={16} strokeWidth={1.5} aria-hidden="true" />,
};

export function TypeSelect({ value, onChange, className }: { value: TypeFilter; onChange: (value: TypeFilter) => void; className?: string }) {
  return (
    <Select aria-label="File type" value={value} onChange={(event) => onChange(event.target.value as TypeFilter)} wrapperClassName={className}>
      {TYPE_OPTIONS.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </Select>
  );
}

export function SortSelect({ sort, onChange, className }: { sort: Sort; onChange: (sort: Sort) => void; className?: string }) {
  const preset = presetIdOf(sort);
  return (
    <Select
      aria-label="Sort by"
      value={preset ?? "custom"}
      onChange={(event) => {
        const next = SORT_PRESETS.find((option) => option.id === event.target.value);
        if (next) onChange(next.sort);
      }}
      wrapperClassName={className}
    >
      {SORT_PRESETS.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
      {preset ? null : <option value="custom">{sortLabel(sort)}</option>}
    </Select>
  );
}

export function ViewSwitch({ value, onChange, labels, className }: { value: ViewMode; onChange: (value: ViewMode) => void; labels?: boolean; className?: string }) {
  return (
    <Segmented
      label="View"
      value={value}
      onChange={onChange}
      className={className}
      options={VIEW_MODES.map((mode) => ({ value: mode, label: VIEW_LABEL[mode], icon: labels ? undefined : VIEW_ICON[mode] }))}
    />
  );
}

/* ═══ Selection mode ════════════════════════════════════════════════════════ */

export function SelectionBar({
  count,
  canMove,
  canDelete,
  onMove,
  onDelete,
  onClear,
  className,
}: {
  count: number;
  canMove: boolean;
  canDelete: boolean;
  onMove: () => void;
  onDelete: () => void;
  onClear: () => void;
  className?: string;
}) {
  return (
    <div role="toolbar" aria-label="Selected files" className={cn("flex min-h-11 animate-fade-in items-center gap-1", className)}>
      <p className="mr-auto pl-1 text-sm text-[var(--text)]">
        <span className="tabular">{count}</span> selected
      </p>
      <Button variant="secondary" size="sm" onClick={onMove} aria-disabled={!canMove || undefined} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50">
        <FolderInput size={16} strokeWidth={1.5} aria-hidden="true" />
        Move to
      </Button>
      <Button variant="danger-ghost" size="sm" onClick={onDelete} aria-disabled={!canDelete || undefined} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50">
        <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
        Delete
      </Button>
      <Button variant="ghost" size="sm" onClick={onClear}>
        Clear
      </Button>
    </div>
  );
}

/* ═══ Phone: type, sort, view and storage in one sheet ══════════════════════ */

export function FiltersButton({ onClick, active, className }: { onClick: () => void; active: boolean; className?: string }) {
  return (
    <Button variant="secondary" onClick={onClick} className={className} aria-haspopup="dialog">
      <SlidersHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />
      Filters
      {active ? <span className="sr-only">, a type filter is on</span> : null}
    </Button>
  );
}

export function FiltersSheet({
  open,
  onClose,
  typeFilter,
  onType,
  sort,
  onSort,
  view,
  onView,
  storageBytes,
}: {
  open: boolean;
  onClose: () => void;
  typeFilter: TypeFilter;
  onType: (value: TypeFilter) => void;
  sort: Sort;
  onSort: (sort: Sort) => void;
  view: ViewMode;
  onView: (value: ViewMode) => void;
  storageBytes: number;
}) {
  const preset = presetIdOf(sort) ?? "";
  return (
    <Modal open={open} onClose={onClose} title="Filters" sheet>
      <div className="space-y-5">
        <div>
          <p className="mb-1 text-sm font-medium text-[var(--text)]">Type</p>
          <ChipGroup label="File type" value={typeFilter} onChange={onType} options={TYPE_OPTIONS} className="flex-wrap" />
        </div>
        <div>
          <p className="mb-1 text-sm font-medium text-[var(--text)]">Sort</p>
          <ChipGroup
            label="Sort by"
            value={preset}
            onChange={(id) => {
              const next = SORT_PRESETS.find((option) => option.id === id);
              if (next) onSort(next.sort);
            }}
            options={SORT_PRESETS.map((option) => ({ value: option.id, label: option.label }))}
            className="flex-wrap"
          />
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-[var(--text)]">View</p>
          <ViewSwitch value={view} onChange={onView} labels />
        </div>
        <StorageMeter bytes={storageBytes} />
        <Button variant="secondary" block onClick={onClose}>
          Done
        </Button>
      </div>
    </Modal>
  );
}
