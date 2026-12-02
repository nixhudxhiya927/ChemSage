"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Copy, Download, ExternalLink, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FileBadge, rowTitle } from "./FileRow";
import { ITEM_COLUMNS } from "./useLibrary";
import { supabase } from "@/lib/supabase";
import { FAMILY_LABEL, LIBRARY, categoryLabel, downloadsLabel, fileFamily, semesterLabel, type LibraryItem, type LibraryKind } from "@/lib/library";
import type { Course, ExamPaper, ResourceItem } from "@/lib/types";
import { formatBytes, formatDateTime, shortDate } from "@/lib/utils";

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
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [relatedFor, setRelatedFor] = useState<{ id: string; rows: LibraryItem[] }>({ id: "", rows: [] });
  const related = relatedFor.id === item.id ? relatedFor.rows : [];
  const course = courses.find((candidate) => candidate.code === item.course_code);
  const family = fileFamily(item.file_type, item.file_url);
  const isImage = family === "image";
  const title = rowTitle(kind, item);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    panelRef.current?.focus({ preventScroll: true });
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, item.id]);

  useEffect(() => {
    if (!item.course_code) return;
    let alive = true;
    void supabase
      .from(LIBRARY[kind].table)
      .select(ITEM_COLUMNS)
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
  facts.push(["File", [FAMILY_LABEL[family], formatBytes(item.file_size)].filter(Boolean).join(", ")]);
  facts.push(["Downloads", `${downloadsLabel(item.download_count)}${downloaded ? " · including you" : ""}`]);

  return (
    <div className="fixed inset-0 z-[65]" role="dialog" aria-modal="true" aria-label={`Details: ${title}`}>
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
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.file_url} alt="" className="mb-4 max-h-56 w-full rounded-[var(--radius-inner)] bg-[var(--surface)] object-contain" />
          ) : (
            <div className="mb-4 flex h-32 items-center justify-center rounded-[var(--radius-inner)] bg-[var(--surface)]">
              <FileBadge item={item} size={64} />
            </div>
          )}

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

          <div className="mt-5 grid grid-cols-[1fr_auto_auto] gap-2">
            <Button onClick={() => onDownload(item, "download")} size="lg">
              <Download size={17} /> Download
            </Button>
            <Button variant="secondary" size="lg" onClick={() => onDownload(item, "open")} aria-label="Open in a new tab" title="Open in a new tab">
              <ExternalLink size={17} />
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

          {canManage ? (
            <div className="mt-4 flex gap-2">
              <Button variant="secondary" onClick={() => onEdit(item)} className="flex-1">
                <Pencil size={15} /> Edit details
              </Button>
              <Button variant="danger-ghost" onClick={() => onDelete(item)}>
                <Trash2 size={15} /> Delete
              </Button>
            </div>
          ) : null}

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
  );
}
