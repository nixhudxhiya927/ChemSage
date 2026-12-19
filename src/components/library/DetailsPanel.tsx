"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Copy, Download, Eye, FolderInput, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Portal, useLayer } from "@/components/ui/Layer";
import { FileBadge, rowTitle } from "./FileRow";
import { ActivityList } from "./ActivityList";
import { LEGACY_ITEM_COLUMNS } from "./useLibrary";
import { requestTicket } from "@/lib/files";
import { isDemoMode, supabase } from "@/lib/supabase";
import { FAMILY_LABEL, LIBRARY, categoryLabel, downloadsLabel, fileFamily, semesterLabel, type LibraryItem, type LibraryKind } from "@/lib/library";
import type { Course, ExamPaper, ResourceItem } from "@/lib/types";
import { formatBytes, formatDateTime, shortDate, timeAgo } from "@/lib/utils";

/**
 * Everything about one file, and what you can do with it. Slides in from the right on a
 * wide screen and rises from the bottom on a phone. "More from this course" keeps people
 * moving through the library instead of back to the list.
 */
export function DetailsPanel({
  kind,
  item,
  courses,
  canManage,
  downloaded,
  onClose,
  onDownload,
  onCopyLink,
  onEdit,
  onDelete,
  onOpenItem,
  onPreview,
  onMove,
  folderName,
}: {
  kind: LibraryKind;
  item: LibraryItem;
  courses: Course[];
  canManage: boolean;
  downloaded: boolean;
  onClose: () => void;
  onDownload: (item: LibraryItem, mode: "open" | "download") => void;
  onCopyLink: (item: LibraryItem) => void;
  onEdit: (item: LibraryItem) => void;
  onDelete: (item: LibraryItem) => void;
  onOpenItem: (item: LibraryItem) => void;
  onPreview: (item: LibraryItem) => void;
  onMove: (item: LibraryItem) => void;
  folderName?: string | null;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [relatedFor, setRelatedFor] = useState<{ id: string; rows: LibraryItem[] }>({ id: "", rows: [] });
  const related = relatedFor.id === item.id ? relatedFor.rows : [];
  const course = courses.find((candidate) => candidate.code === item.course_code);
  const family = fileFamily(item.file_type, item.file_url);
  const isImage = family === "image";
  const title = rowTitle(kind, item);
  const [thumb, setThumb] = useState<{ id: string; url: string | null } | null>(null);
  const thumbUrl = thumb?.id === item.id ? thumb.url : null;

  // The small preview image made at upload (never counted against the limits)
  useEffect(() => {
    if (isDemoMode || !item.preview_url) return;
    let alive = true;
    requestTicket(kind, item.id, "thumb").then(
      (ticket) => alive && setThumb({ id: item.id, url: ticket.preview }),
      () => alive && setThumb({ id: item.id, url: null }),
    );
    return () => {
      alive = false;
    };
  }, [kind, item.id, item.preview_url]);
  const cover = isDemoMode && isImage ? item.file_url : thumbUrl;

  useLayer(true, onClose);
  useEffect(() => {
    // The portal mounts with this commit; focus the panel once it is in the page
    const frame = requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [item.id]);

  useEffect(() => {
    if (!item.course_code) return;
    let alive = true;
    void supabase
      .from(LIBRARY[kind].table)
      .select(LEGACY_ITEM_COLUMNS)
      .eq("course_code", item.course_code)
      .neq("id", item.id)
      .order(kind === "paper" ? "year" : "created_at", { ascending: false })
      .limit(5)
      .then(({ data }) => {
        if (alive) setRelatedFor({ id: item.id, rows: (data ?? []) as unknown as LibraryItem[] });
      });
    return () => {
      alive = false;
    };
  }, [kind, item.id, item.course_code]);

  const facts: Array<[string, React.ReactNode]> = [];
  if (kind === "paper") {
    const paper = item as ExamPaper;
    facts.push(["Exam", `${paper.exam_type}, ${paper.year}`]);
  } else {
    facts.push(["Type", categoryLabel((item as ResourceItem).category)]);
  }
  facts.push(["Course", course ? `${course.code}${course.name !== course.code ? `, ${course.name}` : ""}` : item.course_code || "Not set"]);
  if (folderName) facts.push(["Folder", folderName]);
  facts.push(["Semester", semesterLabel(item.semester) || "Not set"]);
  if (item.faculty) facts.push(["Instructor", item.faculty]);
  facts.push([
    "Uploaded by",
    item.uploader ? (
      <Link href={`/profile/${item.uploader.id}`} className="text-[var(--accent-ink)] hover:underline">
        {item.uploader.name}
      </Link>
    ) : (
      "Former member"
    ),
  ]);
  facts.push(["Added", formatDateTime(item.created_at)]);
  if (item.updated_at && Math.abs(new Date(item.updated_at).getTime() - new Date(item.created_at).getTime()) > 60_000) facts.push(["Updated", formatDateTime(item.updated_at)]);
  if (item.moved_at) {
    facts.push([
      "Last moved",
      <span key="moved">
        {item.mover ? (
          <Link href={`/profile/${item.mover.id}`} className="text-[var(--accent-ink)] hover:underline">
            {item.mover.name}
          </Link>
        ) : (
          "A former member"
        )}
        , {timeAgo(item.moved_at)}
      </span>,
    ]);
  }
  facts.push(["File", [FAMILY_LABEL[family], formatBytes(item.file_size)].filter(Boolean).join(", ")]);
  facts.push(["Downloads", `${downloadsLabel(item.download_count)}${downloaded ? " · including you" : ""}`]);

  return (
    <Portal>
      <div className="fixed inset-0 z-[65]" role="dialog" aria-modal="true" aria-label={`Details: ${title}`} data-layer="">
        <div className="absolute inset-0 bg-[var(--scrim)] animate-backdrop-enter md:bg-[color-mix(in_srgb,var(--scrim)_45%,transparent)]" onClick={onClose} />
        <div
          ref={panelRef}
          tabIndex={-1}
          className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] animate-sheet-up flex-col overflow-hidden rounded-t-[var(--radius-sheet)] bg-[var(--overlay)] shadow-[var(--elev-lg)] outline-none md:inset-y-3 md:left-auto md:right-3 md:max-h-none md:w-[26rem] md:animate-panel-in md:rounded-[var(--radius-sheet)]"
        >
          <div className="flex items-center justify-between gap-2 px-5 pb-2 pt-4">
            <p className="text-xs font-medium text-[var(--muted)]">{kind === "paper" ? "Past paper" : "Resource Vault"}</p>
            <button type="button" onClick={onClose} aria-label="Close details" className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
              <X size={19} />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
            <button
              type="button"
              onClick={() => onPreview(item)}
              aria-label={`Preview ${title}`}
              className="group mb-4 block w-full overflow-hidden rounded-[var(--radius-inner)] bg-[var(--surface)]"
            >
              {cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cover} alt="" className="max-h-56 w-full object-contain object-top transition-transform duration-[var(--t-ui)] group-hover:scale-[1.02]" />
              ) : (
                <span className="flex h-32 items-center justify-center">
                  <FileBadge item={item} size={64} />
                </span>
              )}
            </button>

            <h2 className="text-h2 break-words">{title}</h2>
            {kind === "note" && (item as ResourceItem).description ? (
              <p className="mt-2 whitespace-pre-line text-sm text-[var(--muted)]">{(item as ResourceItem).description}</p>
            ) : null}
            {kind === "note" && (item as ResourceItem).tags?.length ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(item as ResourceItem).tags.map((tag) => (
                  <span key={tag} className="pill">
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}

            <div className="mt-5 grid grid-cols-[1fr_1fr_auto] gap-2">
              <Button onClick={() => onPreview(item)} size="lg">
                <Eye size={17} /> Preview
              </Button>
              <Button variant="secondary" size="lg" onClick={() => onDownload(item, "download")}>
                <Download size={17} /> Download
              </Button>
              <Button variant="secondary" size="lg" onClick={() => onCopyLink(item)} aria-label="Copy link" title="Copy link">
                <Copy size={17} />
              </Button>
            </div>

            <dl className="mt-6 divide-y divide-[var(--rule)] rounded-[var(--radius-inner)] bg-[var(--surface)] px-4">
              {facts.map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-4 py-2.5 text-sm">
                  <dt className="shrink-0 text-[var(--muted)]">{label}</dt>
                  <dd className="min-w-0 text-right text-[var(--text)]">{value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => onMove(item)} className="flex-1">
                <FolderInput size={15} /> Move
              </Button>
              {canManage ? (
                <>
                  <Button variant="secondary" onClick={() => onEdit(item)} className="flex-1">
                    <Pencil size={15} /> Edit details
                  </Button>
                  <Button variant="danger-ghost" onClick={() => onDelete(item)}>
                    <Trash2 size={15} /> Delete
                  </Button>
                </>
              ) : null}
            </div>

            <ActivityList itemId={item.id} version={item.moved_at ?? item.updated_at} />

            {related.length ? (
              <section className="mt-7">
                <h3 className="mb-2 text-sm font-semibold text-[var(--text)]">More from {item.course_code}</h3>
                <ul className="stagger space-y-0.5">
                  {related.map((other) => (
                    <li key={other.id}>
                      <button type="button" onClick={() => onOpenItem(other)} className="pressable flex w-full items-center gap-3 rounded-[var(--radius-md)] px-2 py-2 text-left hover:bg-[var(--hover)]">
                        <FileBadge item={other} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-[var(--text)]">
                            {kind === "paper" ? `${(other as ExamPaper).exam_type} ${(other as ExamPaper).year}` : (other as ResourceItem).title}
                          </span>
                          <span className="block truncate text-xs text-[var(--muted)]">{shortDate(other.created_at)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
      </div>
    </Portal>
  );
}
