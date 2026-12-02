"use client";

import { ChevronDown, ChevronUp, Folder as FolderIcon, Star } from "lucide-react";
import type { ResourceItem } from "@/lib/types";
import { categoryLabel } from "@/lib/labels";
import { cn, timeAgo } from "@/lib/utils";
import { IconButton } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Missing } from "@/components/ui/Kit";
import { Skeleton } from "@/components/ui/Feedback";
import { RowMenu, type MenuItem } from "./Menu";
import { COLUMN_SORT, GLYPH_ICONS, courseLine, glyphKind, plural, sizeParts, type Sort, type VaultFolder, type ViewMode } from "./lib";

export interface FolderInfo {
  files: number;
  folders: number;
  bytes: number;
}

export type ColumnId = "name" | "uploader" | "modified" | "size" | "downloads";

export interface Selection {
  files: ReadonlySet<string>;
  folders: ReadonlySet<string>;
}

export interface FileViewsProps {
  view: ViewMode;
  paneOpen: boolean;
  folders: VaultFolder[];
  files: ResourceItem[];
  selection: Selection;
  /** Checkboxes stay visible (something is selected, or the phone's Select mode is on). */
  checkboxes: boolean;
  /** Phone Select mode: a tap toggles the row instead of opening it. */
  tapSelects: boolean;
  openId: string | null;
  stars: ReadonlySet<string>;
  sort: Sort;
  arrived: ReadonlySet<string>;
  folderInfo: (folder: VaultFolder) => FolderInfo;
  fileMenu: (file: ResourceItem) => MenuItem[];
  folderMenu: (folder: VaultFolder) => MenuItem[];
  onOpenFile: (file: ResourceItem) => void;
  onOpenFolder: (folder: VaultFolder) => void;
  /** key is "f:<id>" for a file, "d:<id>" for a folder; range is a shift-click */
  onToggle: (key: string, range: boolean) => void;
  onToggleAll: () => void;
  onStar: (file: ResourceItem) => void;
  onSortColumn: (column: ColumnId) => void;
}

/* ═══ Small parts ════════════════════════════════════════════════════════════ */

const isShift = (event: Event) => "shiftKey" in event && Boolean((event as MouseEvent).shiftKey);

/** Row actions on a pointer device show on hover or focus; touch screens always show them. */
const reveal =
  "[@media(hover:hover)]:opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 transition-opacity duration-[var(--t-ui)] ease-[var(--ease-out)]";

const modifiedOf = (file: ResourceItem) => file.updated_at || file.created_at;

export function Glyph({ type, folder, size = 16, className }: { type?: string | null; folder?: boolean; size?: number; className?: string }) {
  const Icon = folder ? FolderIcon : GLYPH_ICONS[glyphKind(type)];
  return <Icon size={size} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" className={cn("shrink-0 text-[var(--muted)]", className)} />;
}

export function SizeFigure({ bytes }: { bytes?: number | null }) {
  const parts = sizeParts(bytes);
  if (!parts) return <Missing label="No size" />;
  return (
    <span className="tabular whitespace-nowrap">
      {parts.value}
      <span className="ml-1 text-xs text-[var(--muted)]">{parts.unit}</span>
    </span>
  );
}

/** The glyph at rest; on hover, focus or once anything is selected the checkbox takes its place. */
function SelectSlot({
  glyph,
  checked,
  visible,
  label,
  onToggle,
}: {
  glyph: React.ReactNode;
  checked: boolean;
  visible: boolean;
  label: string;
  onToggle: (range: boolean) => void;
}) {
  const shown = visible || checked;
  return (
    <span className="relative flex h-5 w-5 shrink-0 items-center justify-center">
      <span
        aria-hidden="true"
        className={cn(
          "flex transition-opacity duration-[var(--t-ui)] ease-[var(--ease-out)]",
          shown ? "opacity-0" : "group-hover/row:opacity-0 group-focus-within/row:opacity-0",
        )}
      >
        {glyph}
      </span>
      <input
        type="checkbox"
        checked={checked}
        aria-label={label}
        onChange={(event) => onToggle(isShift(event.nativeEvent))}
        onClick={(event) => event.stopPropagation()}
        className={cn(
          "absolute left-px top-px transition-opacity duration-[var(--t-ui)] ease-[var(--ease-out)]",
          shown ? "opacity-100" : "opacity-0 @max-xl/vault:hidden group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100",
        )}
      />
    </span>
  );
}

function StarButton({ starred, title, onStar, className }: { starred: boolean; title: string; onStar: () => void; className?: string }) {
  return (
    <IconButton
      aria-label={`Star ${title}`}
      aria-pressed={starred}
      onClick={(event) => {
        event.stopPropagation();
        onStar();
      }}
      className={className}
    >
      <Star size={16} strokeWidth={1.5} className={starred ? "fill-[var(--text)] text-[var(--text)]" : ""} />
    </IconButton>
  );
}

/** A shared click rule for rows: controls handle themselves, shift extends, ctrl toggles, a plain click opens. */
function makeRowClick(props: FileViewsProps) {
  return (event: React.MouseEvent, key: string, open: () => void) => {
    if ((event.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    if (event.shiftKey) {
      event.preventDefault();
      props.onToggle(key, true);
      return;
    }
    if (event.metaKey || event.ctrlKey || props.tapSelects) {
      props.onToggle(key, false);
      return;
    }
    open();
  };
}

/** The open row's 2px accent bar sits inside its left edge; a table row draws it on its first cell (Safari ignores shadows on rows). */
const BAR = "shadow-[inset_2px_0_0_var(--accent)]";

function rowTone({ open, checked, bar = true }: { open: boolean; checked: boolean; bar?: boolean }) {
  if (open) return cn("bg-[var(--active)]", bar && BAR);
  if (checked) return "bg-[var(--active)]";
  return "hover:bg-[var(--surface)]";
}

function folderSubline(info: FolderInfo) {
  if (!info.files && !info.folders) return "Empty";
  const parts = [];
  if (info.files || !info.folders) parts.push(plural(info.files, "file"));
  if (info.folders) parts.push(plural(info.folders, "folder"));
  return parts.join(", ");
}

/* ═══ Views ══════════════════════════════════════════════════════════════════ */

export function FileViews(props: FileViewsProps) {
  const { view, paneOpen } = props;
  if (view === "tiles") return <TilesView {...props} />;
  if (view === "icons") return <IconsView {...props} />;
  if (view === "list") return <ListRows {...props} />;
  // Details: the table from tablet up; two-line rows on a phone, and beside an open details pane
  return (
    <>
      <div className={cn("hidden @xl/vault:block", paneOpen && "@4xl/vault:hidden")}>
        <DetailsTable {...props} />
      </div>
      <div className={cn("@xl/vault:hidden", paneOpen && "@4xl/vault:block")}>
        <ListRows {...props} />
      </div>
    </>
  );
}

/* ─── Details: a plain table on the sheet ─────────────────────────────────── */

function SortHeader({
  column,
  label,
  sort,
  onSort,
  numeric,
}: {
  column: ColumnId;
  label: string;
  sort: Sort;
  onSort: (column: ColumnId) => void;
  /** Number columns keep the label on the right edge, over the figures */
  numeric?: boolean;
}) {
  const spec = COLUMN_SORT[column];
  const active = spec ? sort.key === spec.key : false;
  const Chevron = sort.dir === "asc" ? ChevronUp : ChevronDown;
  return (
    <button
      type="button"
      onClick={() => onSort(column)}
      className={cn(
        "-my-1 inline-flex min-h-11 min-w-11 items-center gap-1 text-xs transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)] hover:text-[var(--text)]",
        numeric ? "justify-end" : "justify-start",
        active ? "text-[var(--text)]" : "text-[var(--muted)]",
      )}
    >
      {label}
      {active ? <Chevron size={16} strokeWidth={1.5} aria-hidden="true" /> : null}
    </button>
  );
}

function ariaSort(column: ColumnId, sort: Sort): "ascending" | "descending" | undefined {
  const spec = COLUMN_SORT[column];
  if (!spec || sort.key !== spec.key) return undefined;
  return sort.dir === "asc" ? "ascending" : "descending";
}

const cell = "h-[var(--row-height)] py-0";
const wide = "hidden @[50rem]/files:table-cell";

function DetailsTable(props: FileViewsProps) {
  const { folders, files, selection, checkboxes, openId, stars, sort, arrived, onSortColumn } = props;
  const onRowClick = makeRowClick(props);
  const total = folders.length + files.length;
  const picked = selection.files.size + selection.folders.size;
  const all = total > 0 && picked === total;

  return (
    <table className="table-fixed">
      <thead>
        <tr className="group/row">
          <th scope="col" aria-sort={ariaSort("name", sort)}>
            <div className="flex items-center gap-3">
              <span className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                <input
                  type="checkbox"
                  aria-label={all ? "Clear the selection" : "Select every row"}
                  checked={all}
                  ref={(element) => {
                    if (element) element.indeterminate = picked > 0 && !all;
                  }}
                  onChange={props.onToggleAll}
                  className={cn(
                    "absolute left-px top-px transition-opacity duration-[var(--t-ui)]",
                    checkboxes || picked ? "opacity-100" : "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100",
                  )}
                />
              </span>
              <SortHeader column="name" label="Name" sort={sort} onSort={onSortColumn} />
            </div>
          </th>
          <th scope="col" aria-sort={ariaSort("uploader", sort)} className={cn("w-[136px]", wide)}>
            <SortHeader column="uploader" label="Uploaded by" sort={sort} onSort={onSortColumn} />
          </th>
          <th scope="col" aria-sort={ariaSort("modified", sort)} className="w-[112px]">
            <SortHeader column="modified" label="Modified" sort={sort} onSort={onSortColumn} />
          </th>
          <th scope="col" aria-sort={ariaSort("size", sort)} className="n w-[84px]">
            <SortHeader column="size" label="Size" sort={sort} onSort={onSortColumn} numeric />
          </th>
          <th scope="col" aria-sort={ariaSort("downloads", sort)} className={cn("n w-[108px]", wide)}>
            <SortHeader column="downloads" label="Downloads" sort={sort} onSort={onSortColumn} numeric />
          </th>
          <th scope="col" className="w-[96px] pr-1">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {folders.map((folder) => {
          const key = `d:${folder.id}`;
          const checked = selection.folders.has(folder.id);
          const info = props.folderInfo(folder);
          return (
            <tr
              key={key}
              data-row-key={key}
              onClick={(event) => onRowClick(event, key, () => props.onOpenFolder(folder))}
              className={cn("group/row cursor-pointer transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)]", rowTone({ open: false, checked }))}
            >
              <td className={cell}>
                <div className="flex min-w-0 items-center gap-3">
                  <SelectSlot glyph={<Glyph folder />} checked={checked} visible={checkboxes} label={`Select ${folder.name}`} onToggle={(range) => props.onToggle(key, range)} />
                  <button
                    type="button"
                    data-open-target={key}
                    onClick={() => (props.tapSelects ? props.onToggle(key, false) : props.onOpenFolder(folder))}
                    className="-my-1 min-w-0 flex-1 py-1 text-left"
                  >
                    <span className="block truncate text-sm font-medium text-[var(--text)]">{folder.name}</span>
                    <span className="block truncate text-xs text-[var(--muted)]">
                      {folderSubline(info)}
                      <span className="@[50rem]/files:hidden">{folder.creator?.name ? `, ${folder.creator.name}` : ""}</span>
                    </span>
                  </button>
                </div>
              </td>
              <td className={cn(cell, wide, "truncate text-sm text-[var(--muted)]")}>{folder.creator?.name || <Missing label="Unknown" />}</td>
              <td className={cn(cell, "truncate text-sm text-[var(--muted)]")}>{timeAgo(folder.created_at)}</td>
              <td className={cn(cell, "n text-sm")}>
                <SizeFigure bytes={info.bytes} />
              </td>
              <td className={cn(cell, wide, "n text-sm")}>
                <Missing label="Not counted for folders" />
              </td>
              <td className={cn(cell, "pr-1")}>
                <div className="flex items-center justify-end">
                  <span className="h-11 w-11" aria-hidden="true" />
                  <RowMenu label={`More actions for ${folder.name}`} items={props.folderMenu(folder)} className={reveal} />
                </div>
              </td>
            </tr>
          );
        })}
        {files.map((file) => {
          const key = `f:${file.id}`;
          const checked = selection.files.has(file.id);
          const open = openId === file.id;
          const starred = stars.has(file.id);
          return (
            <tr
              key={key}
              data-row-key={key}
              onClick={(event) => onRowClick(event, key, () => props.onOpenFile(file))}
              className={cn(
                "group/row cursor-pointer transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)]",
                rowTone({ open, checked, bar: false }),
                arrived.has(file.id) && "animate-row-in",
              )}
            >
              <td className={cn(cell, open && BAR)}>
                <div className="flex min-w-0 items-center gap-3">
                  <SelectSlot glyph={<Glyph type={file.file_type} />} checked={checked} visible={checkboxes} label={`Select ${file.title}`} onToggle={(range) => props.onToggle(key, range)} />
                  <button
                    type="button"
                    data-open-target={key}
                    aria-expanded={open}
                    onClick={() => (props.tapSelects ? props.onToggle(key, false) : props.onOpenFile(file))}
                    className="-my-1 min-w-0 flex-1 py-1 text-left"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-sm font-medium text-[var(--text)]" title={file.title}>
                        {file.title}
                      </span>
                      {file.status === "deleted" ? <Badge variant="error">Deleted</Badge> : null}
                    </span>
                    <span className="block truncate text-xs text-[var(--muted)]">
                      {courseLine(file) || categoryLabel(file.category)}
                      <span className="@[50rem]/files:hidden">{file.author?.name ? `, ${file.author.name}` : ""}</span>
                    </span>
                  </button>
                </div>
              </td>
              <td className={cn(cell, wide, "truncate text-sm text-[var(--muted)]")}>{file.author?.name || <Missing label="Unknown" />}</td>
              <td className={cn(cell, "truncate text-sm text-[var(--muted)]")}>{timeAgo(modifiedOf(file))}</td>
              <td className={cn(cell, "n text-sm")}>
                <SizeFigure bytes={file.file_size} />
              </td>
              <td className={cn(cell, wide, "n tabular text-sm")}>{file.download_count ?? 0}</td>
              <td className={cn(cell, "pr-1")}>
                <div className="flex items-center justify-end">
                  <StarButton starred={starred} title={file.title} onStar={() => props.onStar(file)} className={starred || open ? "" : reveal} />
                  <RowMenu label={`More actions for ${file.title}`} items={props.fileMenu(file)} className={open ? "" : reveal} />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/* ─── List: two-line rows ─────────────────────────────────────────────────── */

function ListRows(props: FileViewsProps) {
  const { folders, files, selection, checkboxes, openId, stars, arrived } = props;
  const onRowClick = makeRowClick(props);
  return (
    <ul className="border-t border-[var(--rule)]">
      {folders.map((folder) => {
        const key = `d:${folder.id}`;
        const checked = selection.folders.has(folder.id);
        const info = props.folderInfo(folder);
        return (
          <li
            key={key}
            data-row-key={key}
            onClick={(event) => onRowClick(event, key, () => props.onOpenFolder(folder))}
            className={cn(
              "group/row flex min-h-[var(--row-height)] cursor-pointer items-center gap-3 border-b border-[var(--rule)] pl-3 pr-1 transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)]",
              rowTone({ open: false, checked }),
            )}
          >
            <SelectSlot glyph={<Glyph folder />} checked={checked} visible={checkboxes} label={`Select ${folder.name}`} onToggle={(range) => props.onToggle(key, range)} />
            <button
              type="button"
              data-open-target={key}
              onClick={() => (props.tapSelects ? props.onToggle(key, false) : props.onOpenFolder(folder))}
              className="-my-1 min-w-0 flex-1 py-1 text-left"
            >
              <span className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text)]">{folder.name}</span>
                {info.bytes ? (
                  <span className="shrink-0 text-xs text-[var(--muted)]">
                    <SizeFigure bytes={info.bytes} />
                  </span>
                ) : null}
              </span>
              <span className="block truncate text-xs text-[var(--muted)]">
                {folderSubline(info)}
                {folder.creator?.name ? `, ${folder.creator.name}` : ""}
              </span>
            </button>
            <span className="h-11 w-11 shrink-0" aria-hidden="true" />
            <RowMenu label={`More actions for ${folder.name}`} items={props.folderMenu(folder)} wrapperClassName="hidden @xl/vault:inline-flex" className={reveal} />
          </li>
        );
      })}
      {files.map((file) => {
        const key = `f:${file.id}`;
        const checked = selection.files.has(file.id);
        const open = openId === file.id;
        const starred = stars.has(file.id);
        const meta = [courseLine(file) || categoryLabel(file.category), file.author?.name, timeAgo(modifiedOf(file))].filter(Boolean).join(", ");
        return (
          <li
            key={key}
            data-row-key={key}
            onClick={(event) => onRowClick(event, key, () => props.onOpenFile(file))}
            className={cn(
              "group/row flex min-h-[var(--row-height)] cursor-pointer items-center gap-3 border-b border-[var(--rule)] pl-3 pr-1 transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)]",
              rowTone({ open, checked }),
              arrived.has(file.id) && "animate-row-in",
            )}
          >
            <SelectSlot glyph={<Glyph type={file.file_type} />} checked={checked} visible={checkboxes} label={`Select ${file.title}`} onToggle={(range) => props.onToggle(key, range)} />
            <button
              type="button"
              data-open-target={key}
              aria-expanded={open}
              onClick={() => (props.tapSelects ? props.onToggle(key, false) : props.onOpenFile(file))}
              className="-my-1 min-w-0 flex-1 py-1 text-left"
            >
              <span className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text)]" title={file.title}>
                  {file.title}
                </span>
                {file.status === "deleted" ? <Badge variant="error">Deleted</Badge> : null}
                <span className="shrink-0 text-xs text-[var(--muted)]">
                  <SizeFigure bytes={file.file_size} />
                </span>
              </span>
              <span className="block truncate text-xs text-[var(--muted)]">{meta}</span>
            </button>
            <StarButton starred={starred} title={file.title} onStar={() => props.onStar(file)} className={starred || open ? "" : reveal} />
            <RowMenu label={`More actions for ${file.title}`} items={props.fileMenu(file)} wrapperClassName="hidden @xl/vault:inline-flex" className={open ? "" : reveal} />
          </li>
        );
      })}
    </ul>
  );
}

/* ─── Tiles: 3 across with 64px glyphs ────────────────────────────────────── */

function tileTone({ open, checked }: { open: boolean; checked: boolean }) {
  if (open || checked) return "border-[var(--control-strong)] bg-[var(--active)]";
  return "border-[var(--border)] bg-[var(--raised)] hover:border-[var(--control)] hover:bg-[var(--surface)]";
}

function TilesView(props: FileViewsProps) {
  const { folders, files, selection, checkboxes, openId, stars, arrived } = props;
  const onRowClick = makeRowClick(props);
  return (
    <ul className="grid grid-cols-1 gap-4 @md/files:grid-cols-2 @2xl/files:grid-cols-3">
      {folders.map((folder) => {
        const key = `d:${folder.id}`;
        const checked = selection.folders.has(folder.id);
        return (
          <li
            key={key}
            data-row-key={key}
            onClick={(event) => onRowClick(event, key, () => props.onOpenFolder(folder))}
            className={cn(
              "group/row relative flex min-h-[120px] cursor-pointer items-center gap-4 rounded-[var(--radius-inner)] border p-4 transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)]",
              tileTone({ open: false, checked }),
            )}
          >
            <TileCheck checked={checked} visible={checkboxes} label={`Select ${folder.name}`} onToggle={(range) => props.onToggle(key, range)} />
            <Glyph folder size={64} />
            <button
              type="button"
              data-open-target={key}
              onClick={() => (props.tapSelects ? props.onToggle(key, false) : props.onOpenFolder(folder))}
              className="-my-1 min-w-0 flex-1 py-1 text-left"
            >
              <span className="line-clamp-2 text-sm font-medium text-[var(--text)]">{folder.name}</span>
              <span className="mt-1 block truncate text-xs text-[var(--muted)]">{folderSubline(props.folderInfo(folder))}</span>
            </button>
          </li>
        );
      })}
      {files.map((file) => {
        const key = `f:${file.id}`;
        const checked = selection.files.has(file.id);
        const open = openId === file.id;
        const starred = stars.has(file.id);
        return (
          <li
            key={key}
            data-row-key={key}
            onClick={(event) => onRowClick(event, key, () => props.onOpenFile(file))}
            className={cn(
              "group/row relative flex min-h-[120px] cursor-pointer items-center gap-4 rounded-[var(--radius-inner)] border py-4 pl-4 pr-11 transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)]",
              tileTone({ open, checked }),
              arrived.has(file.id) && "animate-row-in",
            )}
          >
            <TileCheck checked={checked} visible={checkboxes} label={`Select ${file.title}`} onToggle={(range) => props.onToggle(key, range)} />
            <Glyph type={file.file_type} size={64} />
            <button
              type="button"
              data-open-target={key}
              aria-expanded={open}
              onClick={() => (props.tapSelects ? props.onToggle(key, false) : props.onOpenFile(file))}
              className="-my-1 min-w-0 flex-1 py-1 text-left"
            >
              <span className="line-clamp-2 text-sm font-medium text-[var(--text)]">{file.title}</span>
              <span className="mt-1 block truncate text-xs text-[var(--muted)]">
                {[categoryLabel(file.category), courseLine(file)].filter(Boolean).join(", ")}
              </span>
              <span className="block truncate text-xs text-[var(--muted)]">
                <SizeFigure bytes={file.file_size} />
                <span className="tabular">, {plural(file.download_count ?? 0, "download")}</span>
              </span>
            </button>
            <StarButton
              starred={starred}
              title={file.title}
              onStar={() => props.onStar(file)}
              className={cn("absolute right-0 top-0", starred || open ? "" : reveal)}
            />
          </li>
        );
      })}
    </ul>
  );
}

function TileCheck({ checked, visible, label, onToggle }: { checked: boolean; visible: boolean; label: string; onToggle: (range: boolean) => void }) {
  const shown = visible || checked;
  return (
    <input
      type="checkbox"
      checked={checked}
      aria-label={label}
      onChange={(event) => onToggle(isShift(event.nativeEvent))}
      onClick={(event) => event.stopPropagation()}
      className={cn(
        "absolute left-2 top-2 z-[1] transition-opacity duration-[var(--t-ui)] ease-[var(--ease-out)]",
        shown ? "opacity-100" : "opacity-0 @max-xl/vault:hidden group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100",
      )}
    />
  );
}

/* ─── Icons: 6 across with 96px glyphs ────────────────────────────────────── */

function IconsView(props: FileViewsProps) {
  const { folders, files, selection, checkboxes, openId, stars, arrived } = props;
  const onRowClick = makeRowClick(props);
  const tone = (open: boolean, checked: boolean) =>
    open || checked ? "bg-[var(--active)]" : "hover:bg-[var(--surface)]";
  return (
    <ul className="grid grid-cols-3 gap-4 @2xl/files:grid-cols-6">
      {folders.map((folder) => {
        const key = `d:${folder.id}`;
        const checked = selection.folders.has(folder.id);
        return (
          <li
            key={key}
            data-row-key={key}
            onClick={(event) => onRowClick(event, key, () => props.onOpenFolder(folder))}
            className={cn(
              "group/row relative flex cursor-pointer flex-col items-center gap-2 rounded-[var(--radius-inner)] px-2 pb-3 pt-4 text-center transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)]",
              tone(false, checked),
            )}
          >
            <TileCheck checked={checked} visible={checkboxes} label={`Select ${folder.name}`} onToggle={(range) => props.onToggle(key, range)} />
            <Glyph folder size={96} className="h-16 w-16 @2xl/files:h-24 @2xl/files:w-24" />
            <button
              type="button"
              data-open-target={key}
              onClick={() => (props.tapSelects ? props.onToggle(key, false) : props.onOpenFolder(folder))}
              className="min-h-11 w-full"
            >
              <span className="line-clamp-2 text-sm text-[var(--text)]">{folder.name}</span>
            </button>
          </li>
        );
      })}
      {files.map((file) => {
        const key = `f:${file.id}`;
        const checked = selection.files.has(file.id);
        const open = openId === file.id;
        const starred = stars.has(file.id);
        return (
          <li
            key={key}
            data-row-key={key}
            onClick={(event) => onRowClick(event, key, () => props.onOpenFile(file))}
            className={cn(
              "group/row relative flex cursor-pointer flex-col items-center gap-2 rounded-[var(--radius-inner)] px-2 pb-3 pt-4 text-center transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)]",
              tone(open, checked),
              arrived.has(file.id) && "animate-row-in",
            )}
          >
            <TileCheck checked={checked} visible={checkboxes} label={`Select ${file.title}`} onToggle={(range) => props.onToggle(key, range)} />
            {starred ? (
              <Star size={16} strokeWidth={1.5} aria-hidden="true" className="absolute right-3 top-3 fill-[var(--text)] text-[var(--text)]" />
            ) : null}
            <Glyph type={file.file_type} size={96} className="h-16 w-16 @2xl/files:h-24 @2xl/files:w-24" />
            <button
              type="button"
              data-open-target={key}
              aria-expanded={open}
              aria-label={starred ? `${file.title}, starred` : undefined}
              onClick={() => (props.tapSelects ? props.onToggle(key, false) : props.onOpenFile(file))}
              className="min-h-11 w-full"
            >
              <span className="line-clamp-2 text-sm text-[var(--text)]">{file.title}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* ═══ Loading: the final layout in flat grey bars ═══════════════════════════ */

const SKELETON_ROWS = 7;

export function FilesSkeleton({ view, paneOpen }: { view: ViewMode; paneOpen: boolean }) {
  if (view === "tiles") {
    return (
      <ul aria-hidden="true" className="grid grid-cols-1 gap-4 @md/files:grid-cols-2 @2xl/files:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index} className="flex min-h-[120px] items-center gap-4 rounded-[var(--radius-inner)] border border-[var(--border)] p-4">
            <Skeleton className="h-16 w-14" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-3 w-2/5" />
            </div>
          </li>
        ))}
      </ul>
    );
  }
  if (view === "icons") {
    return (
      <ul aria-hidden="true" className="grid grid-cols-3 gap-4 @2xl/files:grid-cols-6">
        {Array.from({ length: 12 }, (_, index) => (
          <li key={index} className="flex flex-col items-center gap-3 px-2 pb-3 pt-4">
            <Skeleton className="h-16 w-14 @2xl/files:h-24 @2xl/files:w-20" />
            <Skeleton className="h-4 w-4/5" />
          </li>
        ))}
      </ul>
    );
  }
  const rows = (
    <ul aria-hidden="true" className="border-t border-[var(--rule)]">
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <li key={index} className="flex min-h-[var(--row-height)] items-center gap-3 border-b border-[var(--rule)] px-3">
          <Skeleton className="h-4 w-4" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
          <Skeleton className="h-3 w-10" />
        </li>
      ))}
    </ul>
  );
  if (view === "list") return rows;
  return (
    <>
      <div className={cn("hidden @xl/vault:block", paneOpen && "@4xl/vault:hidden")} aria-hidden="true">
        <table className="table-fixed">
          <thead>
            <tr>
              <th>Name</th>
              <th className={cn("w-[136px]", wide)}>Uploaded by</th>
              <th className="w-[112px]">Modified</th>
              <th className="n w-[84px]">Size</th>
              <th className={cn("n w-[108px]", wide)}>Downloads</th>
              <th className="w-[96px]" />
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: SKELETON_ROWS }, (_, index) => (
              <tr key={index}>
                <td className={cell}>
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-4 w-4" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-3/5" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                </td>
                <td className={cn(cell, wide)}>
                  <Skeleton className="h-4 w-24" />
                </td>
                <td className={cell}>
                  <Skeleton className="h-4 w-16" />
                </td>
                <td className={cn(cell, "n")}>
                  <Skeleton className="ml-auto h-4 w-12" />
                </td>
                <td className={cn(cell, "n", wide)}>
                  <Skeleton className="ml-auto h-4 w-8" />
                </td>
                <td className={cell} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={cn("@xl/vault:hidden", paneOpen && "@4xl/vault:block")}>{rows}</div>
    </>
  );
}
