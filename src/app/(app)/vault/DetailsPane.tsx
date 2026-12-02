"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, Download, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { Comment as CommentRecord, Profile, ResourceItem, ResourceVersion } from "@/lib/types";
import { categoryLabel, courseShort } from "@/lib/labels";
import { supabase } from "@/lib/supabase";
import { clockTime, cn, timeAgo } from "@/lib/utils";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { EmptyState, ErrorBlock, Skeleton } from "@/components/ui/Feedback";
import { FieldError, Input } from "@/components/ui/Input";
import { Missing, RowCard, UnderlineTabs } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { Glyph, SizeFigure } from "./FileViews";
import { RowMenu, type MenuItem } from "./Menu";
import { courseLine, folderLabel, stamp, versionLabel, type VaultFolder } from "./lib";

type CommentRow = CommentRecord & { user?: { id?: string; name?: string | null; roll_no?: string | null } | null };
type VersionRow = ResourceVersion & { author?: { name?: string | null } | null };

interface Thread {
  id: string;
  comments: CommentRow[];
  versions: VersionRow[];
  error: string | null;
  loadedAt: Date | null;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const isShown = (element: HTMLElement) => element.getClientRects().length > 0;

const COMMENT_COLUMNS = "*, user:profiles!user_id(id, name, roll_no)";

/**
 * One file's facts, comments and versions. On a wide sheet it is a tonal panel 4 columns
 * wide beside the list; on a tablet a 384px sheet over the list with a scrim; on a phone a
 * full-screen sheet with Back. The element is the same; container queries move it.
 */
export function DetailsPane({
  file,
  profile,
  starred,
  animate,
  related,
  folders,
  revision,
  menuItems,
  onClose,
  onDownload,
  onStar,
  onOpenRelated,
}: {
  file: ResourceItem;
  profile: Profile;
  starred: boolean;
  animate: boolean;
  related: ResourceItem[];
  folders: VaultFolder[];
  /** Bumps when the file gets a new version, so the history reloads */
  revision: number;
  menuItems: MenuItem[];
  onClose: () => void;
  onDownload: () => void;
  onStar: () => void;
  onOpenRelated: (file: ResourceItem) => void;
}) {
  const paneRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const inputId = useId();
  const errorId = useId();
  const [tab, setTab] = useState<"comments" | "versions">("comments");
  const [thread, setThread] = useState<Thread | null>(null);
  const [reload, setReload] = useState(0);
  const [draft, setDraft] = useState({ id: file.id, text: "" });
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<{ id: string; message: string } | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<CommentRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const text = draft.id === file.id ? draft.text : "";
  const error = postError?.id === file.id ? postError.message : null;
  const loading = !thread || thread.id !== file.id;

  /* Comments and versions for this file */
  useEffect(() => {
    let live = true;
    const run = async () => {
      const [commentRes, versionRes] = await Promise.all([
        supabase.from("comments").select(COMMENT_COLUMNS).eq("resource_id", file.id).order("created_at", { ascending: true }),
        supabase.from("resource_versions").select("*, author:profiles!changed_by(name)").eq("resource_id", file.id).order("created_at", { ascending: false }),
      ]);
      if (!live) return;
      const failure = commentRes.error?.message ?? versionRes.error?.message ?? null;
      setThread((prev) => {
        const same = prev?.id === file.id;
        if (failure) {
          return { id: file.id, comments: same ? prev.comments : [], versions: same ? prev.versions : [], error: failure, loadedAt: same ? prev.loadedAt : null };
        }
        return {
          id: file.id,
          comments: Array.isArray(commentRes.data) ? (commentRes.data as CommentRow[]) : [],
          versions: Array.isArray(versionRes.data) ? (versionRes.data as VersionRow[]) : [],
          error: null,
          loadedAt: new Date(),
        };
      });
    };
    void run();
    return () => {
      live = false;
    };
  }, [file.id, reload, revision]);

  /* As an overlay (tablet sheet, phone screen) focus moves inside; beside the list it stays on the row */
  useEffect(() => {
    const node = paneRef.current;
    if (!node || getComputedStyle(node).position !== "fixed") return;
    const first = Array.from(node.querySelectorAll<HTMLElement>("[data-pane-close]")).find(isShown);
    (first ?? node).focus({ preventScroll: true });
  }, []);

  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const node = paneRef.current;
    if (!node) return;
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab" || getComputedStyle(node).position !== "fixed") return;
    const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isShown);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const versions = useMemo(() => {
    const current = versionLabel(file.version);
    const rows = (thread && thread.id === file.id ? thread.versions : []).map((version) => ({
      id: version.id,
      label: versionLabel(version.version),
      when: version.created_at,
      author: version.author?.name ?? "",
      note: version.change_note ?? "",
      size: version.file_size ?? null,
      url: version.file_url,
      current: versionLabel(version.version) === current,
    }));
    if (!rows.some((row) => row.current)) {
      rows.unshift({
        id: "current",
        label: current,
        when: file.updated_at || file.created_at,
        author: file.author?.name ?? "",
        note: "",
        size: file.file_size ?? null,
        url: file.file_url,
        current: true,
      });
    }
    return rows;
  }, [thread, file]);

  const comments = thread && thread.id === file.id ? thread.comments : [];

  const post = async () => {
    const content = text.trim();
    if (!content || posting) return;
    setPosting(true);
    setPostError(null);
    const { data, error: insertError } = await supabase
      .from("comments")
      .insert({ resource_id: file.id, user_id: profile.id, content })
      .select(COMMENT_COLUMNS)
      .single();
    setPosting(false);
    if (insertError || !data) {
      setPostError({ id: file.id, message: insertError?.message ?? "Couldn't post the comment. Try again." });
      return;
    }
    const row = data as CommentRow;
    setDraft({ id: file.id, text: "" });
    setFresh(row.id);
    setThread((prev) => (prev && prev.id === file.id ? { ...prev, comments: [...prev.comments, row] } : prev));
  };

  const removeComment = async () => {
    const target = confirming;
    if (!target) return;
    setDeleting(true);
    const { error: deleteError } = await supabase.from("comments").delete().eq("id", target.id);
    setDeleting(false);
    setConfirming(null);
    if (deleteError) {
      toast.error("Couldn't delete the comment", { description: deleteError.message });
      return;
    }
    setThread((prev) => (prev ? { ...prev, comments: prev.comments.filter((comment) => comment.id !== target.id) } : prev));
    const mine = target.user_id === profile.id;
    toast("Deleted the comment.", {
      duration: 5000,
      action: mine
        ? {
            label: "Undo",
            onClick: () => {
              void (async () => {
                const { error: undoError } = await supabase
                  .from("comments")
                  .insert({ id: target.id, resource_id: target.resource_id ?? file.id, user_id: target.user_id, content: target.content, created_at: target.created_at });
                if (undoError) toast.error("Couldn't bring the comment back", { description: undoError.message });
                else setReload((value) => value + 1);
              })();
            },
          }
        : undefined,
    });
  };

  const isAdmin = profile.role === "admin";
  const folderName = file.folder_id ? folderLabel(folders, file.folder_id) : "All files";

  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-[54] hidden animate-backdrop-enter bg-[var(--scrim)] @xl/vault:block @4xl/vault:hidden" />
      <aside
        ref={paneRef}
        tabIndex={-1}
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className={cn(
          // phone: a full-screen sheet
          "fixed inset-0 z-[55] flex flex-col overflow-y-auto overscroll-contain bg-[var(--ground)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] outline-none @4xl/vault:pb-5",
          // tablet: a 384px sheet over the list
          "@xl/vault:left-auto @xl/vault:w-96 @xl/vault:rounded-l-[var(--radius-sheet)] @xl/vault:bg-[var(--overlay)] @xl/vault:shadow-[var(--elev-lg)]",
          // wide: a tonal panel, 4 columns beside the list, with its own scroll
          "@4xl/vault:sticky @4xl/vault:inset-auto @4xl/vault:top-4 @4xl/vault:z-auto @4xl/vault:col-span-4 @4xl/vault:max-h-[calc(100dvh-var(--topbar-h)-3rem)] @4xl/vault:w-auto @4xl/vault:self-start @4xl/vault:rounded-[var(--radius-card)] @4xl/vault:bg-[var(--surface)] @4xl/vault:shadow-none",
          animate && "animate-slide-in-right",
        )}
      >
        <div className="-mt-2 flex items-center justify-between @xl/vault:-mr-3 @xl/vault:justify-end">
          <Button variant="ghost" size="sm" data-pane-close onClick={onClose} className="-ml-3 @xl/vault:hidden">
            <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
            Back
          </Button>
          <span className="hidden @xl/vault:inline-flex">
            <IconButton data-pane-close aria-label="Close details" onClick={onClose}>
              <X size={16} strokeWidth={1.5} />
            </IconButton>
          </span>
        </div>

        <Glyph type={file.file_type} size={96} className="-ml-2" />
        <h2 id={titleId} className="text-h2 mt-3 break-words">
          {file.title}
        </h2>
        {file.status === "deleted" ? (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]">
            <Badge variant="error">Deleted</Badge>
            {isAdmin ? "Restore it from the menu." : "Admins can restore it."}
          </p>
        ) : null}

        <div className="-ml-1 mt-3 flex flex-wrap items-center gap-1">
          <Button variant="secondary" size="sm" onClick={onDownload} disabled={file.status === "deleted"}>
            <Download size={16} strokeWidth={1.5} aria-hidden="true" />
            Download
          </Button>
          <Button variant="secondary" size="sm" aria-pressed={starred} onClick={onStar}>
            <Star size={16} strokeWidth={1.5} aria-hidden="true" className={starred ? "fill-[var(--text)]" : ""} />
            {starred ? "Starred" : "Star"}
          </Button>
          <RowMenu label={`More actions for ${file.title}`} items={menuItems} />
        </div>

        <dl className="mt-4 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 text-sm">
          <Fact label="Type">{categoryLabel(file.category) || <Missing />}</Fact>
          <Fact label="Course">{courseShort(file.course_code) || file.subject || <Missing />}</Fact>
          <Fact label="Uploaded by">
            {file.author?.name ? `${file.author.name}, ${timeAgo(file.created_at)}` : timeAgo(file.created_at)}
          </Fact>
          <Fact label="Size">
            <SizeFigure bytes={file.file_size} />
          </Fact>
          <Fact label="Downloads">
            <span className="tabular">{file.download_count ?? 0}</span>
          </Fact>
          <Fact label="Version">
            <span className="tabular">{versionLabel(file.version)}</span>
          </Fact>
          <Fact label="Folder">{folderName || <Missing />}</Fact>
        </dl>

        {file.tags?.length ? (
          <ul aria-label="Tags" className="mt-3 flex flex-wrap gap-1.5">
            {file.tags.map((tag) => (
              <li key={tag}>
                <Badge>{tag}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
        {file.description ? <p className="text-body mt-3 whitespace-pre-line break-words">{file.description}</p> : null}

        <UnderlineTabs
          label="File activity"
          className="mt-5"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "comments", label: "Comments", count: loading ? undefined : comments.length },
            { value: "versions", label: "Versions", count: loading ? undefined : versions.length },
          ]}
        />

        {tab === "comments" ? (
          <div role="tabpanel" aria-label="Comments" className="pt-3">
            {thread?.error && thread.id === file.id ? (
              <ErrorBlock
                what="comments"
                lastUpdated={thread.loadedAt ? clockTime(thread.loadedAt) : undefined}
                onRetry={() => setReload((value) => value + 1)}
                className="mb-2"
              />
            ) : null}
            {loading ? (
              <ul aria-hidden="true" className="space-y-3 py-1">
                {[0, 1].map((index) => (
                  <li key={index} className="flex gap-3">
                    <span className="size-8 shrink-0 overflow-hidden rounded-full">
                      <Skeleton className="size-full" />
                    </span>
                    <div className="flex-1 space-y-2 pt-1">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-4 w-4/5" />
                    </div>
                  </li>
                ))}
              </ul>
            ) : comments.length ? (
              <ul>
                {comments.map((comment) => {
                  const mine = comment.user_id === profile.id;
                  return (
                    <li key={comment.id} className={cn("group/row flex gap-3 py-2", fresh === comment.id && "animate-row-in")}>
                      <Avatar name={comment.user?.name ?? ""} size={32} />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-baseline gap-2">
                          <span className="truncate text-sm font-medium text-[var(--text)]">{mine ? "You" : comment.user?.name || "Classmate"}</span>
                          <span className="tabular shrink-0 text-xs text-[var(--muted)]">{stamp(comment.created_at)}</span>
                        </p>
                        <p className="whitespace-pre-line break-words text-sm text-[var(--text)]">{comment.content}</p>
                      </div>
                      {mine || isAdmin ? (
                        <IconButton
                          size="sm"
                          tone="danger"
                          aria-label={mine ? "Delete your comment" : `Delete ${comment.user?.name ? `${comment.user.name}'s` : "this"} comment`}
                          onClick={() => setConfirming(comment)}
                          className="-my-1.5 -mr-2 [@media(hover:hover)]:opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100"
                        >
                          <Trash2 size={16} strokeWidth={1.5} />
                        </IconButton>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : !thread?.error ? (
              <EmptyState title="No comments on this file yet." className="my-1" />
            ) : null}

            <form
              className="mt-3 flex items-start gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void post();
              }}
            >
              <label htmlFor={inputId} className="sr-only">
                Add a comment
              </label>
              <Input
                id={inputId}
                value={text}
                maxLength={2000}
                placeholder="Add a comment"
                error={Boolean(error)}
                aria-describedby={error ? errorId : undefined}
                onChange={(event) => setDraft({ id: file.id, text: event.target.value })}
                className="min-w-0 flex-1"
              />
              <Button type="submit" variant="secondary" disabled={!text.trim()} loading={posting}>
                Post
              </Button>
            </form>
            <FieldError id={errorId}>{error}</FieldError>
          </div>
        ) : (
          <div role="tabpanel" aria-label="Versions" className="pt-3">
            {thread?.error && thread.id === file.id ? (
              <ErrorBlock
                what="versions"
                lastUpdated={thread.loadedAt ? clockTime(thread.loadedAt) : undefined}
                onRetry={() => setReload((value) => value + 1)}
                className="mb-2"
              />
            ) : null}
            {loading ? (
              <ul aria-hidden="true" className="space-y-3 py-1">
                {[0, 1].map((index) => (
                  <li key={index} className="space-y-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-4 w-4/5" />
                  </li>
                ))}
              </ul>
            ) : (
              <ul>
                {versions.map((version) => (
                  <li key={version.id} className="flex items-start gap-3 border-b border-[var(--rule)] py-2 last:border-b-0">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="tabular text-sm font-medium text-[var(--text)]">{version.label}</span>
                        {version.current ? <Badge>Current</Badge> : null}
                      </p>
                      <p className="truncate text-xs text-[var(--muted)]">{[stamp(version.when), version.author].filter(Boolean).join(", ")}</p>
                      {version.note ? <p className="mt-0.5 break-words text-sm text-[var(--text)]">{version.note}</p> : null}
                    </div>
                    <span className="shrink-0 pt-0.5 text-sm">
                      <SizeFigure bytes={version.size} />
                    </span>
                    <IconButton
                      size="sm"
                      aria-label={`Download version ${version.label}`}
                      onClick={() => window.open(version.url, "_blank", "noopener,noreferrer")}
                      className="-my-1.5 -mr-2"
                    >
                      <Download size={16} strokeWidth={1.5} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {related.length ? (
          <section aria-labelledby={`${titleId}-related`} className="mt-5">
            <h3 id={`${titleId}-related`} className="text-h3 mb-2">
              Related files
            </h3>
            <ul className="space-y-2">
              {related.map((item) => (
                <li key={item.id}>
                  <RowCard
                    onClick={() => onOpenRelated(item)}
                    leading={<Glyph type={item.file_type} />}
                    title={item.title}
                    meta={[categoryLabel(item.category), courseLine(item)].filter(Boolean).join(", ")}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </aside>

      <ConfirmDialog
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        onConfirm={() => void removeComment()}
        loading={deleting}
        confirmLabel="Delete"
        title={confirming && confirming.user_id === profile.id ? "Delete your comment?" : `Delete ${confirming?.user?.name ? `${confirming.user.name}'s` : "this"} comment?`}
        description={confirming ? `"${confirming.content.length > 120 ? `${confirming.content.slice(0, 117)}...` : confirming.content}" will be removed from ${file.title}.` : ""}
      />
    </>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="flex min-h-7 items-center text-[var(--muted)]">{label}</dt>
      <dd className="flex min-h-7 min-w-0 items-center break-words py-1 text-[var(--text)]">{children}</dd>
    </>
  );
}
