"use client";

import { FileText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorBlock } from "@/components/ui/Feedback";
import { Missing, Panel, RowCard, ViewAll } from "@/components/ui/Kit";
import { categoryLabel, courseShort } from "@/lib/labels";
import { clockTime, formatBytes, timeAgo } from "@/lib/utils";
import { plural, type FileRow, type FilesData } from "./data";
import type { Source } from "./hooks";
import { RowsSkeleton } from "./pieces";

function fileMeta(file: FileRow, userId: string) {
  const course = file.courseCode ? courseShort(file.courseCode) : courseShort(file.subject) || categoryLabel(file.category);
  const who = file.uploaderId === userId ? "You" : file.uploaderName;
  return [course, who, timeAgo(file.createdAt)].filter(Boolean).join(", ");
}

/** Row 3, left: the newest three files classmates added, each opening in the Vault's details pane. */
export function VaultPanel({
  userId,
  files,
  arrived,
  onUpload,
}: {
  userId: string;
  files: Source<FilesData>;
  arrived: ReadonlySet<string>;
  onUpload: () => void;
}) {
  let body: React.ReactNode;
  if (files.error) {
    body = <ErrorBlock what="files" lastUpdated={files.updatedAt ? clockTime(files.updatedAt) : undefined} onRetry={files.retry} />;
  } else if (!files.data) {
    body = <RowsSkeleton count={3} leading="glyph" trailing label="Loading files" />;
  } else if (!files.data.rows.length) {
    body = (
      <EmptyState
        title="No files yet."
        action={
          <Button variant="secondary" size="sm" onClick={onUpload}>
            Upload notes
          </Button>
        }
      />
    );
  } else {
    body = (
      <ul className="flex flex-col gap-2">
        {files.data.rows.map((file) => {
          const size = formatBytes(file.size);
          return (
            <li key={file.id} className={arrived.has(file.id) ? "animate-row-in" : undefined}>
              <RowCard
                href={`/vault?file=${encodeURIComponent(file.id)}`}
                leading={<FileText size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />}
                title={file.title}
                meta={fileMeta(file, userId)}
                trailing={<span className="shrink-0 text-xs text-[var(--muted)] tabular">{size || <Missing label="Size unknown" />}</span>}
              />
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Panel
      title="Vault"
      titleId="home-vault"
      count={files.data && !files.error ? plural(files.data.total, "file") : undefined}
      action={<ViewAll href="/vault" label="View all files" />}
      className="col-span-12 @min-[700px]:col-span-6"
    >
      {body}
    </Panel>
  );
}
