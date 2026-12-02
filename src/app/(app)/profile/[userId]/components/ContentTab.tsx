"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, ArchiveRestore, FileText, ScrollText } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { EmptyState, ErrorBlock } from "@/components/ui/Feedback";
import { ConfirmDialog } from "@/components/ui/Modal";
import { categoryLabel, courseShort } from "@/lib/labels";
import { supabase } from "@/lib/supabase";
import type { ExamPaper, Profile, ResourceItem } from "@/lib/types";
import { clockTime, shortDate } from "@/lib/utils";
import { firstNameOf, plural } from "./data";
import { ActionRow, RowIcon, RowSkeletons, SettingsSection, SettingsStack } from "./parts";

const PAGE = 10;

type Kind = "resource" | "paper";
type Item = (ResourceItem | ExamPaper) & { status?: "active" | "deleted" };

const KIND = {
  resource: {
    table: "resources",
    title: "Files",
    what: "files",
    one: "file",
    icon: FileText,
    empty: "No files uploaded yet.",
    cta: { label: "Upload notes", href: "/vault?new=1" },
  },
  paper: {
    table: "exam_papers",
    title: "Past papers",
    what: "past papers",
    one: "paper",
    icon: ScrollText,
    empty: "No past papers contributed yet.",
    cta: { label: "Contribute a paper", href: "/archive?new=1" },
  },
} as const;

function titleOf(kind: Kind, item: Item) {
  if (kind === "resource") return (item as ResourceItem).title;
  const paper = item as ExamPaper;
  return [courseShort(paper.course_code ?? "") || paper.subject, paper.exam_type, paper.year].filter(Boolean).join(" ");
}

function metaOf(kind: Kind, item: Item) {
  if (kind === "resource") {
    const file = item as ResourceItem;
    return [categoryLabel(file.category), file.version ? `version ${file.version}` : "", shortDate(file.created_at)].filter(Boolean).join(", ");
  }
  const paper = item as ExamPaper;
  return [paper.subject, paper.semester, shortDate(paper.created_at)].filter(Boolean).join(", ");
}

function hrefOf(kind: Kind, item: Item) {
  if (kind === "resource") return `/vault?file=${encodeURIComponent(item.id)}`;
  const paper = item as ExamPaper;
  return `/archive?q=${encodeURIComponent(paper.course_code || paper.subject)}`;
}

/**
 * Uploads: the person's files and past papers, ten at a time, newest first. Each row opens
 * the item where it lives; Archive hides it from everyone (with a confirm that names it) and
 * Restore brings it back.
 */
export default function ContentTab({
  profile,
  isOwner,
  isAdmin,
  onChange,
}: {
  profile: Profile;
  isOwner: boolean;
  isAdmin: boolean;
  onChange?: () => void;
}) {
  return (
    <SettingsStack>
      <UploadList kind="resource" profile={profile} isOwner={isOwner} isAdmin={isAdmin} onChange={onChange} />
      <UploadList kind="paper" profile={profile} isOwner={isOwner} isAdmin={isAdmin} onChange={onChange} />
    </SettingsStack>
  );
}

function UploadList({
  kind,
  profile,
  isOwner,
  isAdmin,
  onChange,
}: {
  kind: Kind;
  profile: Profile;
  isOwner: boolean;
  isAdmin: boolean;
  onChange?: () => void;
}) {
  const spec = KIND[kind];
  const [items, setItems] = useState<Item[] | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [confirm, setConfirm] = useState<Item | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const canManage = isOwner || isAdmin;

  useEffect(() => {
    let alive = true;
    const from = page * PAGE;
    let query = supabase.from(spec.table).select("*").eq("uploaded_by", profile.id);
    // Archived items stay visible only to their owner and admins
    if (!canManage) query = query.neq("status", "deleted");
    query
      .order("created_at", { ascending: false })
      .range(from, from + PAGE - 1)
      .then(
      ({ data, error: loadError }) => {
        if (!alive) return;
        setLoading(false);
        if (loadError) {
          setError(true);
          return;
        }
        const rows = (data ?? []) as Item[];
        setItems((prev) => (page === 0 || !prev ? rows : [...prev, ...rows.filter((row) => !prev.some((item) => item.id === row.id))]));
        setHasMore(rows.length === PAGE);
        setUpdatedAt(new Date());
        setError(false);
      },
      () => {
        if (!alive) return;
        setLoading(false);
        setError(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [spec.table, profile.id, canManage, page, attempt]);

  const retry = useCallback(() => {
    setLoading(true);
    setError(false);
    setAttempt((n) => n + 1);
  }, []);

  const setStatus = async (item: Item, status: "active" | "deleted") => {
    setBusy(item.id);
    const { error: updateError } = await supabase.from(spec.table).update({ status }).eq("id", item.id);
    setBusy(null);
    setConfirm(null);
    const name = titleOf(kind, item);
    if (updateError) {
      toast.error(status === "deleted" ? `Couldn't archive ${name}.` : `Couldn't restore ${name}.`);
      return;
    }
    setItems((prev) => prev?.map((row) => (row.id === item.id ? { ...row, status } : row)) ?? prev);
    onChange?.();
    toast(status === "deleted" ? `Archived ${name}.` : `Restored ${name}.`, {
      duration: 5000,
      action: {
        label: "Undo",
        onClick: () => void setStatus(item, status === "deleted" ? "active" : "deleted"),
      },
    });
  };

  const active = items?.filter((item) => item.status !== "deleted") ?? [];
  const archived = (items?.length ?? 0) - active.length;
  const downloads = active.reduce((total, item) => total + (item.download_count ?? 0), 0);
  const summary = items
    ? items.length
      ? `${plural(active.length, spec.one)} with ${plural(downloads, "download")}${archived ? `; ${archived} archived` : ""}${hasMore ? ", more below" : ""}.`
      : isOwner
        ? `Nothing yet; your ${spec.what} show here.`
        : `${firstNameOf(profile.name)} has none yet.`
    : undefined;

  return (
    <SettingsSection title={spec.title} summary={summary}>
      {error && !items ? (
        <ErrorBlock what={spec.what} lastUpdated={updatedAt ? clockTime(updatedAt) : undefined} onRetry={retry} />
      ) : !items ? (
        <RowSkeletons count={3} />
      ) : !items.length ? (
        <EmptyState
          title={spec.empty}
          action={
            isOwner ? (
              <ButtonLink href={spec.cta.href} variant="secondary" size="sm">
                {spec.cta.label}
              </ButtonLink>
            ) : undefined
          }
        />
      ) : (
        <>
          <ul className="space-y-2">
            {items.map((item) => {
              const name = titleOf(kind, item);
              const isArchived = item.status === "deleted";
              return (
                <li key={item.id}>
                  <ActionRow
                    href={isArchived ? undefined : hrefOf(kind, item)}
                    leading={<RowIcon icon={spec.icon} />}
                    title={name}
                    meta={metaOf(kind, item)}
                    muted={isArchived}
                    trailing={
                      isArchived ? (
                        <Badge variant="neutral">Archived</Badge>
                      ) : (
                        <span className="shrink-0 text-right text-sm text-[var(--text)]">
                          <span className="tabular">{item.download_count ?? 0}</span>
                          <span className="ml-1 text-xs text-[var(--muted)]">{(item.download_count ?? 0) === 1 ? "download" : "downloads"}</span>
                        </span>
                      )
                    }
                    action={
                      canManage ? (
                        isArchived ? (
                          <IconButton aria-label={`Restore ${name}`} title="Restore" disabled={busy === item.id} onClick={() => void setStatus(item, "active")}>
                            <ArchiveRestore size={16} strokeWidth={1.5} aria-hidden="true" />
                          </IconButton>
                        ) : (
                          <IconButton aria-label={`Archive ${name}`} title="Archive" tone="danger" disabled={busy === item.id} onClick={() => setConfirm(item)}>
                            <Archive size={16} strokeWidth={1.5} aria-hidden="true" />
                          </IconButton>
                        )
                      ) : undefined
                    }
                  />
                </li>
              );
            })}
          </ul>
          {error ? <ErrorBlock className="mt-3" what={`more ${spec.what}`} lastUpdated={updatedAt ? clockTime(updatedAt) : undefined} onRetry={retry} /> : null}
          {hasMore ? (
            <div className="mt-4 flex justify-end">
              <Button
                variant="secondary"
                loading={loading}
                onClick={() => {
                  setLoading(true);
                  setPage((n) => n + 1);
                }}
              >
                {loading ? "Loading" : `Show ${PAGE} more`}
              </Button>
            </div>
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm && void setStatus(confirm, "deleted")}
        loading={confirm !== null && busy === confirm.id}
        title={confirm ? `Archive ${titleOf(kind, confirm)}?` : "Archive"}
        description={`It leaves ${kind === "resource" ? "the Vault" : "Past Papers"} for everyone. You can restore it here.`}
        confirmLabel="Archive"
      />
    </SettingsSection>
  );
}
