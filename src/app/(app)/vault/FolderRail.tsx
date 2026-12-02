"use client";

import { Fragment } from "react";
import { Folder as FolderIcon, Files, Star, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProgressBar } from "@/components/ui/Kit";
import { ErrorBlock, Skeleton } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Input";
import {
  STORAGE_LIMIT,
  STORAGE_LIMIT_LABEL,
  folderLabel,
  folderPath,
  isTopCustom,
  isTopSemester,
  locationFromKey,
  locationKey,
  sizeText,
  type Location,
  type VaultFolder,
} from "./lib";

export interface RailCounts {
  all: number;
  starred: number;
  bySemester: Map<string, number>;
  byFolder: Map<string, number>;
  bytes: number;
}

/** "/vault", "/vault?view=starred", "/vault?semester=2", "/vault?folder=f-lab": real links, so a new tab works. */
export function hrefFor(location: Location) {
  switch (location.kind) {
    case "starred":
      return "/vault?view=starred";
    case "semester":
      return `/vault?semester=${location.semester}`;
    case "folder":
      return `/vault?folder=${encodeURIComponent(location.id)}`;
    default:
      return "/vault";
  }
}

/** A plain click moves inside the page; a modified click opens the link as the browser would. */
export function inPageClick(event: React.MouseEvent, run: () => void) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  run();
}

/** Semesters that hold a folder or a file, plus the one being looked at. */
function railSemesters(folders: VaultFolder[], counts: RailCounts, location: Location) {
  const set = new Set<string>();
  folders.filter(isTopSemester).forEach((folder) => folder.semester && set.add(folder.semester));
  counts.bySemester.forEach((count, semester) => count > 0 && set.add(semester));
  if (location.kind === "semester") set.add(location.semester);
  return [...set].sort((a, b) => Number(a) - Number(b));
}

/** The rail row a location lights up: a nested folder lights its top-level folder. */
function activeRailKey(location: Location, folders: VaultFolder[]) {
  if (location.kind !== "folder") return locationKey(location);
  const top = folderPath(folders, location.id)[0];
  return top ? `folder:${top.id}` : locationKey(location);
}

const byName = (a: VaultFolder, b: VaultFolder) => a.name.localeCompare(b.name, undefined, { numeric: true });

function RailRow({
  icon: Icon,
  label,
  count,
  location,
  active,
  indent,
  onNavigate,
}: {
  icon: LucideIcon;
  label: string;
  count: number;
  location: Location;
  active: boolean;
  indent?: boolean;
  onNavigate: (location: Location) => void;
}) {
  return (
    <li className={indent ? "pl-6" : undefined}>
      <a
        href={hrefFor(location)}
        onClick={(event) => inPageClick(event, () => onNavigate(location))}
        aria-current={active ? "true" : undefined}
        className={cn(
          "flex h-11 items-center gap-3 rounded-full border-y-4 border-transparent bg-clip-padding px-3 text-sm transition-[background-color,color,transform] duration-[var(--t-ui)] ease-[var(--ease-out)] active:scale-[0.985]",
          active ? "bg-[var(--active)] font-medium text-[var(--text)]" : "text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]",
        )}
      >
        <Icon size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="tabular text-xs font-normal text-[var(--muted)]">{count}</span>
      </a>
    </li>
  );
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-1 mt-[22px] px-3 text-xs font-normal text-[var(--muted)]">{children}</h2>;
}

/* ═══ The rail: 3 columns, no fill, sticky under the toolbar ════════════════ */

export function FolderRail({
  folders,
  counts,
  location,
  loading,
  error,
  lastUpdated,
  onRetry,
  onNavigate,
}: {
  folders: VaultFolder[];
  counts: RailCounts;
  location: Location;
  loading: boolean;
  error: string | null;
  lastUpdated?: string;
  onRetry: () => void;
  onNavigate: (location: Location) => void;
}) {
  const active = activeRailKey(location, folders);
  const semesters = railSemesters(folders, counts, location);
  const custom = folders.filter(isTopCustom).sort(byName);

  if (loading) {
    return (
      <div aria-hidden="true">
        {Array.from({ length: 2 }, (_, index) => (
          <div key={index} className="flex h-11 items-center gap-3 px-3">
            <Skeleton className="h-4 w-4" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-3 w-4" />
          </div>
        ))}
        <Skeleton className="mx-3 mb-2 mt-[26px] h-3 w-16" />
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="flex h-11 items-center gap-3 px-3">
            <Skeleton className="h-4 w-4" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-3 w-4" />
          </div>
        ))}
        <Skeleton className="mx-3 mt-[26px] h-1 w-auto" />
      </div>
    );
  }

  return (
    <nav aria-label="Folders">
      {error ? <ErrorBlock what="folders" lastUpdated={lastUpdated} onRetry={onRetry} className="mb-2 px-3" /> : null}
      <ul>
        <RailRow icon={Files} label="All files" count={counts.all} location={{ kind: "root" }} active={active === "root"} onNavigate={onNavigate} />
        <RailRow icon={Star} label="Starred" count={counts.starred} location={{ kind: "starred" }} active={active === "starred"} onNavigate={onNavigate} />
      </ul>

      <GroupLabel>Semesters</GroupLabel>
      {semesters.length ? (
        <ul>
          {semesters.map((semester) => (
            <Fragment key={semester}>
              <RailRow
                icon={FolderIcon}
                label={`Semester ${semester}`}
                count={counts.bySemester.get(semester) ?? 0}
                location={{ kind: "semester", semester }}
                active={active === `sem:${semester}`}
                onNavigate={onNavigate}
              />
              {folders
                .filter((folder) => isTopSemester(folder) && folder.semester === semester)
                .sort(byName)
                .map((folder) => (
                  <RailRow
                    key={folder.id}
                    indent
                    icon={FolderIcon}
                    label={folder.name}
                    count={counts.byFolder.get(folder.id) ?? 0}
                    location={{ kind: "folder", id: folder.id }}
                    active={active === `folder:${folder.id}`}
                    onNavigate={onNavigate}
                  />
                ))}
            </Fragment>
          ))}
        </ul>
      ) : (
        <p className="px-3 py-3 text-sm text-[var(--muted)]">No semester folders yet.</p>
      )}

      <GroupLabel>Folders</GroupLabel>
      {custom.length ? (
        <ul>
          {custom.map((folder) => (
            <RailRow
              key={folder.id}
              icon={FolderIcon}
              label={folder.name}
              count={counts.byFolder.get(folder.id) ?? 0}
              location={{ kind: "folder", id: folder.id }}
              active={active === `folder:${folder.id}`}
              onNavigate={onNavigate}
            />
          ))}
        </ul>
      ) : (
        <p className="px-3 py-3 text-sm text-[var(--muted)]">No folders yet.</p>
      )}

      <StorageMeter bytes={counts.bytes} className="mt-[22px] px-3" />
    </nav>
  );
}

/* ═══ Storage: the true ratio, a 2px minimum so it shows ═══════════════════ */

export function StorageMeter({ bytes, className }: { bytes: number; className?: string }) {
  const ratio = bytes / STORAGE_LIMIT;
  return (
    <div className={className}>
      <p className="mb-2 text-xs text-[var(--muted)]">Storage</p>
      <ProgressBar value={bytes} max={STORAGE_LIMIT} startLabel={sizeText(bytes) || "0 MB"} endLabel={STORAGE_LIMIT_LABEL} label="Vault storage used" />
      {ratio >= 0.8 ? <p className="mt-1 text-xs text-[var(--warning)]">Storage is {Math.round(ratio * 100)}% full.</p> : null}
    </div>
  );
}

/* ═══ Phone and tablet: the same places as one select ═══════════════════════ */

export function FolderSelect({
  folders,
  counts,
  location,
  onNavigate,
  className,
  disabled,
}: {
  folders: VaultFolder[];
  counts: RailCounts;
  location: Location;
  onNavigate: (location: Location) => void;
  className?: string;
  disabled?: boolean;
}) {
  const value = locationKey(location);
  const semesters = railSemesters(folders, counts, location);
  const custom = folders.filter(isTopCustom).sort(byName);
  const listed = new Set<string>(["root", "starred", ...semesters.map((s) => `sem:${s}`)]);
  folders.filter((folder) => folder.parent_id === null).forEach((folder) => listed.add(`folder:${folder.id}`));
  const nested = location.kind === "folder" && !listed.has(value);

  return (
    <Select
      aria-label="Folder"
      value={value}
      disabled={disabled}
      onChange={(event) => onNavigate(locationFromKey(event.target.value))}
      wrapperClassName={className}
    >
      <option value="root">All files ({counts.all})</option>
      <option value="starred">Starred ({counts.starred})</option>
      {semesters.length ? (
        <optgroup label="Semesters">
          {semesters.map((semester) => (
            <Fragment key={semester}>
              <option value={`sem:${semester}`}>
                Semester {semester} ({counts.bySemester.get(semester) ?? 0})
              </option>
              {folders
                .filter((folder) => isTopSemester(folder) && folder.semester === semester)
                .sort(byName)
                .map((folder) => (
                  <option key={folder.id} value={`folder:${folder.id}`}>
                    Semester {semester}, {folder.name} ({counts.byFolder.get(folder.id) ?? 0})
                  </option>
                ))}
            </Fragment>
          ))}
        </optgroup>
      ) : null}
      {custom.length ? (
        <optgroup label="Folders">
          {custom.map((folder) => (
            <option key={folder.id} value={`folder:${folder.id}`}>
              {folder.name} ({counts.byFolder.get(folder.id) ?? 0})
            </option>
          ))}
        </optgroup>
      ) : null}
      {nested && location.kind === "folder" ? (
        <option value={value}>
          {folderLabel(folders, location.id) || "This folder"} ({counts.byFolder.get(location.id) ?? 0})
        </option>
      ) : null}
    </Select>
  );
}
