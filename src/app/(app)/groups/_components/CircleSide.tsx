"use client";

import Link from "next/link";
import { FileText, X } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { EmptyState, ErrorBlock } from "@/components/ui/Feedback";
import { SampleNotice, ViewAll } from "@/components/ui/Kit";
import type { ResourceItem } from "@/lib/types";
import { cn, formatBadge, timeAgo } from "@/lib/utils";
import type { CirclePerson } from "./circles";

export type BlockState = "loading" | "ready" | "error";

const rowClasses =
  "-mx-2 flex min-h-12 items-center gap-3 rounded-[var(--radius-inner)] px-2 transition-[background-color,transform] duration-[var(--t-ui)] ease-[var(--ease-out)] hover:bg-[var(--hover)] active:scale-[0.985]";

const bar = "block animate-skeleton rounded-[var(--radius-bar)] bg-[var(--rule)] motion-reduce:animate-none";

/**
 * Members and files: the circle's people as 48px rows with discs, and the recent files from
 * the circle's course as 48px rows with a file glyph, each a link. Leave circle sits at the
 * foot in red words, then the one sample-data notice of this full-bleed view.
 */
export function CircleSide({
  headingId,
  description,
  members,
  membersState,
  creatorId,
  meId,
  files,
  filesState,
  filesScope,
  lastUpdated,
  onRetry,
  canLeave,
  onLeave,
  onClose,
}: {
  headingId: string;
  description: string;
  members: CirclePerson[];
  membersState: BlockState;
  creatorId: string;
  meId: string;
  files: ResourceItem[];
  filesState: BlockState;
  /** "CY1020 Organic" or "Physical Chemistry": where the files come from */
  filesScope: string | null;
  lastUpdated: string | null;
  onRetry: () => void;
  canLeave: boolean;
  onLeave: () => void;
  /** Set when the column is shown as a sheet */
  onClose?: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      {onClose ? (
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 pl-5 pr-2">
          <h2 id={headingId} className="text-h2">
            Members and files
          </h2>
          <IconButton onClick={onClose} aria-label="Close members and files">
            <X size={16} strokeWidth={1.5} aria-hidden="true" />
          </IconButton>
        </div>
      ) : (
        <h2 id={headingId} className="sr-only">
          Members and files
        </h2>
      )}

      <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 pb-5", onClose ? "pt-1" : "pt-5")}>
        {description ? <p className="mb-6 text-sm text-[var(--muted)]">{description}</p> : null}

        <section aria-labelledby={`${headingId}-members`}>
          <div className="mb-2 flex items-center gap-2">
            <h3 id={`${headingId}-members`} className="text-h2">
              Members
            </h3>
            {membersState === "ready" || members.length ? <span className="pill tabular">{members.length}</span> : null}
          </div>
          {membersState === "error" ? <ErrorBlock what="members" lastUpdated={lastUpdated ?? undefined} onRetry={onRetry} className="mb-2" /> : null}
          {membersState === "loading" && !members.length ? (
            <ul aria-hidden="true">
              {[0, 1, 2, 3].map((index) => (
                <li key={index} className="flex min-h-12 items-center gap-3">
                  <span className="size-8 shrink-0 rounded-full bg-[var(--rule)]" />
                  <span className="flex-1 space-y-1.5">
                    <span className={cn(bar, "h-3.5 w-32")} />
                    <span className={cn(bar, "h-3 w-20")} />
                  </span>
                </li>
              ))}
            </ul>
          ) : membersState === "ready" && !members.length ? (
            <EmptyState title="Nobody is in this circle yet." />
          ) : (
            <ul>
              {members.map((member) => {
                const me = member.id === meId;
                const detail = [member.id === creatorId ? "Created the circle" : "", formatBadge(member.programme, member.batch_year)]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <li key={member.id}>
                    <Link href={`/profile/${member.id}`} className={rowClasses}>
                      <Avatar name={member.name} src={member.avatar_url} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-[var(--text)]">
                          {member.name}
                          {me ? <span className="text-[var(--muted)]"> (you)</span> : null}
                        </span>
                        {detail ? <span className="block truncate text-xs text-[var(--muted)]">{detail}</span> : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby={`${headingId}-files`} className="mt-6">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 id={`${headingId}-files`} className="text-h2">
              Recent files
            </h3>
            <ViewAll href="/vault" label="View all files in the Vault" />
          </div>
          {filesState === "error" ? <ErrorBlock what="files" lastUpdated={lastUpdated ?? undefined} onRetry={onRetry} className="mb-2" /> : null}
          {filesState === "loading" && !files.length ? (
            <ul aria-hidden="true">
              {[0, 1, 2].map((index) => (
                <li key={index} className="flex min-h-12 items-center gap-3">
                  <span className={cn(bar, "size-4 shrink-0")} />
                  <span className="flex-1 space-y-1.5">
                    <span className={cn(bar, "h-3.5 w-44")} />
                    <span className={cn(bar, "h-3 w-16")} />
                  </span>
                </li>
              ))}
            </ul>
          ) : filesState === "ready" && !files.length ? (
            <EmptyState
              title={filesScope ? `No ${filesScope} files yet.` : "No files shared yet."}
              action={
                <ButtonLink href="/vault?new=1" variant="secondary" size="sm" className="-my-1.5">
                  Upload notes
                </ButtonLink>
              }
            />
          ) : (
            <ul>
              {files.map((file) => (
                <li key={file.id}>
                  <Link href={`/vault?file=${encodeURIComponent(file.id)}`} className={rowClasses}>
                    <FileText size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-[var(--text)]">{file.title}</span>
                      <span className="block truncate text-xs text-[var(--muted)] tabular">{timeAgo(file.created_at)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {canLeave ? (
          <Button variant="danger-ghost" onClick={onLeave} className="-ml-[19px] mt-6">
            Leave circle
          </Button>
        ) : null}

        <SampleNotice className="mt-6" />
      </div>
    </div>
  );
}
