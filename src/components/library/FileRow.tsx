"use client";

import { CheckCircle2, Copy, Download, ExternalLink, Eye, FileImage, FileText, FileType2, File as FileIcon, FolderInput, MoreVertical, Pencil, Presentation, Trash2 } from "lucide-react";
import { Popover, MenuDivider, MenuItem } from "@/components/ui/Menu";
import {
  FAMILY_LABEL,
  FAMILY_TINT,
  categoryLabel,
  fileFamily,
  semesterLabel,
  type FileFamily,
  type LibraryItem,
  type LibraryKind,
} from "@/lib/library";
import type { ExamPaper, ResourceItem } from "@/lib/types";
import { cn, formatBytes, shortDate } from "@/lib/utils";

const FAMILY_ICON: Record<FileFamily, typeof FileIcon> = {
  pdf: FileText,
  image: FileImage,
  doc: FileType2,
  slides: Presentation,
  text: FileText,
  other: FileIcon,
};

/** The coloured file-type tile, the way Drive marks PDFs, documents and slides. */
export function FileBadge({ item, size = 40 }: { item: Pick<LibraryItem, "file_type" | "file_url">; size?: number }) {
  const family = fileFamily(item.file_type, item.file_url);
  const tint = FAMILY_TINT[family];
  const Icon = FAMILY_ICON[family];
  return (
    <span
      aria-label={FAMILY_LABEL[family]}
      role="img"
      className="flex shrink-0 items-center justify-center rounded-[var(--radius-md)] dark:brightness-[0.85] dark:saturate-[0.9]"
      style={{ width: size, height: size, background: tint.bg, color: tint.ink }}
    >
      <Icon size={Math.round(size * 0.48)} strokeWidth={1.8} />
    </span>
  );
}

/** Line 1 of a row: what the file is. */
export function rowTitle(kind: LibraryKind, item: LibraryItem) {
  if (kind === "paper") {
    const paper = item as ExamPaper;
    // The code leads, unless the title already starts with it
    return paper.course_code && !paper.title.toUpperCase().startsWith(paper.course_code.toUpperCase()) ? `${paper.course_code} ${paper.title}` : paper.title;
  }
  return (item as ResourceItem).title;
}

/** Line 2 of a row: the facts you filter by. */
function rowMeta(kind: LibraryKind, item: LibraryItem) {
  if (kind === "paper") {
    const paper = item as ExamPaper;
    return [paper.exam_type, String(paper.year), semesterLabel(paper.semester, true), paper.faculty].filter(Boolean).join(" · ");
  }
  const note = item as ResourceItem;
  return [categoryLabel(note.category), note.course_code, semesterLabel(note.semester, true), note.faculty].filter(Boolean).join(" · ");
}

interface RowActions {
  onOpen: (item: LibraryItem) => void;
  onPreview?: (item: LibraryItem) => void;
  onMove?: (item: LibraryItem) => void;
  onDownload: (item: LibraryItem, mode: "open" | "download") => void;
  onCopyLink: (item: LibraryItem) => void;
  onEdit?: (item: LibraryItem) => void;
  onDelete?: (item: LibraryItem) => void;
}

export function LibraryHeaderRow({ kind }: { kind: LibraryKind }) {
  return (
    <div
      role="row"
      className="hidden h-10 items-center gap-4 border-b border-[var(--border)] px-3 text-xs font-medium text-[var(--muted)] md:grid md:grid-cols-[minmax(0,1fr)_9.5rem_6rem_5rem_8rem]"
    >
      <span role="columnheader">Name</span>
      <span role="columnheader">Uploaded by</span>
      <span role="columnheader">Added</span>
      <span role="columnheader" className="text-right">
        Size
      </span>
      <span role="columnheader" className="sr-only">
        Actions
      </span>
      <span className="sr-only">{kind}</span>
    </div>
  );
}

export function FileRow({
  kind,
  item,
  selected,
  downloaded,
  canManage,
  actions,
}: {
  kind: LibraryKind;
  item: LibraryItem;
  selected?: boolean;
  downloaded?: boolean;
  canManage: boolean;
  actions: RowActions;
}) {
  const title = rowTitle(kind, item);
  return (
    <div
      role="row"
      aria-selected={selected}
      className={cn(
        "group relative grid min-h-[4.25rem] grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-[var(--radius-md)] px-3 transition-colors duration-[var(--t-press)] md:grid-cols-[minmax(0,1fr)_9.5rem_6rem_5rem_8rem]",
        selected ? "bg-[var(--active)]" : "hover:bg-[var(--hover)]",
      )}
    >
      {/* The whole row opens the details; the buttons on the right sit above this layer */}
      <button type="button" onClick={() => actions.onOpen(item)} aria-label={`Details for ${title}`} className="absolute inset-0 rounded-[var(--radius-md)]" />

      <div role="cell" className="pointer-events-none relative flex min-w-0 items-center gap-3.5">
        <FileBadge item={item} />
        <div className="min-w-0">
          <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-[var(--text)]">
            <span className="truncate">{title}</span>
            {downloaded ? <CheckCircle2 size={14} aria-label="You downloaded this" className="shrink-0 text-[var(--positive)]" /> : null}
          </p>
          <p className="truncate text-xs text-[var(--muted)]">
            {rowMeta(kind, item)}
            <span className="md:hidden">{item.uploader?.name ? ` · ${item.uploader.name}` : ""}</span>
            {item.mover && item.moved_by !== item.uploaded_by ? <span className="hidden md:inline">{` · moved by ${item.mover.name}`}</span> : null}
          </p>
        </div>
      </div>

      <div role="cell" className="pointer-events-none relative hidden truncate text-sm text-[var(--muted)] md:block">
        {item.uploader?.name ?? "Former member"}
      </div>
      <div role="cell" className="pointer-events-none relative hidden text-sm text-[var(--muted)] md:block">
        {shortDate(item.created_at)}
      </div>
      <div role="cell" className="pointer-events-none relative hidden text-right text-sm tabular text-[var(--muted)] md:block">
        {formatBytes(item.file_size) || "—"}
      </div>

      <div role="cell" className="relative flex items-center justify-end">
        {actions.onPreview ? (
          <button
            type="button"
            onClick={() => actions.onPreview?.(item)}
            aria-label={`Preview ${title}`}
            title="Preview"
            className="pressable hidden h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--button-hover)] hover:text-[var(--text)] sm:flex"
          >
            <Eye size={18} />
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => actions.onDownload(item, "download")}
          aria-label={`Download ${title}`}
          title="Download"
          className="pressable flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--button-hover)] hover:text-[var(--accent)]"
        >
          <Download size={18} />
        </button>
        <Popover
          align="end"
          label={`Actions for ${title}`}
          trigger={({ open, toggle }) => (
            <button
              type="button"
              data-popover-trigger
              onClick={toggle}
              aria-haspopup="menu"
              aria-expanded={open}
              aria-label={`More actions for ${title}`}
              className="pressable flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--button-hover)] hover:text-[var(--text)]"
            >
              <MoreVertical size={18} />
            </button>
          )}
        >
          {(close) => (
            <>
              {actions.onPreview ? (
                <MenuItem icon={<Eye size={16} />} onSelect={() => (close(), actions.onPreview?.(item))}>
                  Preview
                </MenuItem>
              ) : null}
              <MenuItem icon={<ExternalLink size={16} />} onSelect={() => (close(), actions.onDownload(item, "open"))}>
                Open in a new tab
              </MenuItem>
              <MenuItem icon={<Download size={16} />} onSelect={() => (close(), actions.onDownload(item, "download"))}>
                Download
              </MenuItem>
              <MenuItem icon={<Copy size={16} />} onSelect={() => (close(), actions.onCopyLink(item))}>
                Copy link
              </MenuItem>
              {actions.onMove ? (
                <MenuItem icon={<FolderInput size={16} />} onSelect={() => (close(), actions.onMove?.(item))}>
                  Move to…
                </MenuItem>
              ) : null}
              {canManage && actions.onEdit && actions.onDelete ? (
                <>
                  <MenuDivider />
                  <MenuItem icon={<Pencil size={16} />} onSelect={() => (close(), actions.onEdit?.(item))}>
                    Edit details
                  </MenuItem>
                  <MenuItem icon={<Trash2 size={16} />} tone="danger" onSelect={() => (close(), actions.onDelete?.(item))}>
                    Delete
                  </MenuItem>
                </>
              ) : null}
            </>
          )}
        </Popover>
      </div>
    </div>
  );
}

export function FileRowSkeleton() {
  return (
    <div className="grid min-h-[4.25rem] grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-3 md:grid-cols-[minmax(0,1fr)_9.5rem_6rem_5rem_8rem]">
      <div className="flex items-center gap-3.5">
        <span className="h-10 w-10 shrink-0 animate-skeleton rounded-[var(--radius-md)] bg-[var(--rule)]" />
        <div className="w-full max-w-sm space-y-2">
          <span className="block h-3.5 w-3/4 animate-skeleton rounded bg-[var(--rule)]" />
          <span className="block h-3 w-1/2 animate-skeleton rounded bg-[var(--rule)]" />
        </div>
      </div>
      <span className="hidden h-3 w-24 animate-skeleton rounded bg-[var(--rule)] md:block" />
      <span className="hidden h-3 w-14 animate-skeleton rounded bg-[var(--rule)] md:block" />
      <span className="hidden h-3 w-12 animate-skeleton justify-self-end rounded bg-[var(--rule)] md:block" />
      <span />
    </div>
  );
}
