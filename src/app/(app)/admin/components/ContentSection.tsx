"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Input";
import { Missing } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { categoryLabel } from "@/lib/labels";
import { supabase } from "@/lib/supabase";
import type { ExamPaper, MessageRow, Profile, ResourceItem } from "@/lib/types";
import { cn, formatBytes, timeAgo, timeShort } from "@/lib/utils";
import { int, isDirectRoom, plural, type LogAction, type RoomRow, type Source } from "./adminData";
import { BlockHead, Collapse, RulesSkeleton, SearchField, SourceError } from "./shared";

interface ContentProps {
  resources: Source<ResourceItem[]>;
  papers: Source<ExamPaper[]>;
  rooms: Source<RoomRow[]>;
  messages: Source<MessageRow[]>;
  people: Map<string, Profile>;
  logAdminAction: LogAction;
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const settle = () => new Promise((resolve) => window.setTimeout(resolve, reducedMotion() ? 0 : 180));

/**
 * Moderation: what needs removing? The latest messages across circles and the Global Hub
 * (never direct chats), then every Vault file and past paper with the trash and restore flow.
 */
export default function ContentSection({ resources, papers, rooms, messages, people, logAdminAction }: ContentProps) {
  return (
    <div className="flex flex-col gap-10">
      <MessageModeration messages={messages} rooms={rooms} people={people} logAdminAction={logAdminAction} />
      <FileModeration resources={resources} papers={papers} people={people} logAdminAction={logAdminAction} />
    </div>
  );
}

/* ═══ Messages ═══════════════════════════════════════════════════════════════ */

const PAGE = 20;

function MessageModeration({
  messages,
  rooms,
  people,
  logAdminAction,
}: {
  messages: Source<MessageRow[]>;
  rooms: Source<RoomRow[]>;
  people: Map<string, Profile>;
  logAdminAction: LogAction;
}) {
  const [room, setRoom] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const [deleting, setDeleting] = useState<MessageRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const setMessages = messages.set;

  const roomById = useMemo(() => new Map((rooms.data ?? []).map((row) => [row.id, row])), [rooms.data]);
  /* Only rooms we know are not direct chats: a message in an unknown room is never shown. */
  const channels = useMemo(() => (rooms.data ?? []).filter((row) => !isDirectRoom(row)).sort((a, b) => (a.id === "global" ? -1 : b.id === "global" ? 1 : a.name.localeCompare(b.name))), [rooms.data]);

  const rows = useMemo(() => {
    if (!messages.data || !rooms.data) return null;
    return messages.data
      .filter((message) => {
        const where = roomById.get(message.room_id);
        if (!where || isDirectRoom(where)) return false;
        return room === "all" || message.room_id === room;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [messages.data, rooms.data, roomById, room]);

  const senderOf = (message: MessageRow) => (message.is_anon ? "Anonymous" : people.get(message.sender_id)?.name ?? "A former member");
  const roomOf = (message: MessageRow) => roomById.get(message.room_id)?.name ?? "a circle";

  const confirmDelete = async () => {
    const message = deleting;
    if (!message) return;
    setBusy(true);
    const { error } = await supabase.from("messages").delete().eq("id", message.id);
    setBusy(false);
    if (error) {
      toast.error("Couldn't delete the message.", { description: error.message });
      return;
    }
    const sender = senderOf(message);
    const where = roomOf(message);
    setDeleting(null);
    setLeaving(message.id);
    await settle();
    setLeaving(null);
    setMessages((current) => current.filter((candidate) => candidate.id !== message.id));
    toast(`Deleted the message from ${sender}.`);
    await logAdminAction("delete_message", "message", message.id, {
      sender: message.is_anon ? "" : sender,
      room: where,
      excerpt: message.content.slice(0, 120),
    });
  };

  const failed = messages.error || rooms.error;
  const retry = () => {
    if (messages.error) messages.retry();
    if (rooms.error) rooms.retry();
  };

  return (
    <section aria-labelledby="admin-messages">
      <BlockHead
        title="Messages"
        id="admin-messages"
        meta={rows ? (rows.length ? `Latest ${int(Math.min(shown, rows.length))} of ${int(rows.length)}` : undefined) : undefined}
      >
        <Select
          value={room}
          onChange={(event) => {
            setRoom(event.target.value);
            setShown(PAGE);
          }}
          aria-label="Room"
          wrapperClassName="w-56 max-w-full"
          disabled={!rooms.data}
        >
          <option value="all">Circles and the Global Hub</option>
          {channels.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </Select>
      </BlockHead>

      {failed ? (
        <SourceError
          source={{ error: true, loading: false, updatedAt: messages.updatedAt, retry }}
          what={messages.error ? "messages" : "circles"}
          className="mb-3"
        />
      ) : null}

      {!rows && !failed ? <RulesSkeleton count={4} label="Loading messages" /> : null}

      {rows && !rows.length ? (
        room === "all" ? (
          <EmptyState title="No messages in circles or the Global Hub yet." />
        ) : (
          <EmptyState
            title="No messages in this room."
            action={
              <Button variant="secondary" size="sm" onClick={() => setRoom("all")}>
                Every room
              </Button>
            }
          />
        )
      ) : null}

      {rows && rows.length ? (
        <>
          <ul className="border-t border-[var(--border)]" aria-label="Messages">
            {rows.slice(0, shown).map((message) => {
              const sender = senderOf(message);
              return (
                <li key={message.id}>
                  <Collapse open={leaving !== message.id} gap={false}>
                    <div className="flex items-start gap-3 border-b border-[var(--rule)] py-3">
                      <Avatar name={sender} size={32} className="mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate text-sm">
                            <span className="font-medium text-[var(--text)]">{sender}</span>
                            <span className="text-[var(--muted)]"> in {roomOf(message)}</span>
                          </span>
                          <time
                            dateTime={message.created_at}
                            title={new Date(message.created_at).toLocaleString("en-GB")}
                            className="shrink-0 text-xs text-[var(--muted)] tabular"
                          >
                            {timeShort(message.created_at)}
                          </time>
                        </p>
                        <p className="text-body mt-0.5 line-clamp-2 break-words">{message.content}</p>
                      </div>
                      <Button
                        variant="danger-ghost"
                        size="sm"
                        onClick={() => setDeleting(message)}
                        aria-label={`Delete the message from ${sender} in ${roomOf(message)}`}
                        className="-my-1.5 shrink-0"
                      >
                        Delete
                      </Button>
                    </div>
                  </Collapse>
                </li>
              );
            })}
          </ul>
          {rows.length > shown ? (
            <Button variant="secondary" size="sm" onClick={() => setShown((count) => count + PAGE)} className="mt-3">
              {`Show ${int(Math.min(PAGE, rows.length - shown))} more`}
            </Button>
          ) : null}
        </>
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => (busy ? undefined : setDeleting(null))}
        onConfirm={() => void confirmDelete()}
        loading={busy}
        title={deleting ? `Delete this message from ${senderOf(deleting)} in ${roomOf(deleting)}?` : "Delete message"}
        description={deleting ? `"${excerpt(deleting.content)}" is removed for everyone in the room. This can't be undone.` : ""}
        confirmLabel="Delete"
      />
    </section>
  );
}

function excerpt(text: string, length = 90) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > length ? `${flat.slice(0, length).trimEnd()}...` : flat;
}

/* ═══ Files and papers ═══════════════════════════════════════════════════════ */

type Kind = "resource" | "paper";
type ContentRow = {
  id: string;
  kind: Kind;
  title: string;
  detail: string;
  status: "active" | "deleted";
  size: number;
  downloads: number;
  uploadedBy: string;
  createdAt: string;
};

type TypeFilter = "all" | Kind;
type StatusFilter = "all" | "active" | "deleted";

function paperTitle(paper: ExamPaper) {
  return [paper.course_code, paper.exam_type, paper.year].filter(Boolean).join(" ") || paper.subject;
}

function FileModeration({
  resources,
  papers,
  people,
  logAdminAction,
}: {
  resources: Source<ResourceItem[]>;
  papers: Source<ExamPaper[]>;
  people: Map<string, Profile>;
  logAdminAction: LogAction;
}) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState<TypeFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [pending, setPending] = useState<{ row: ContentRow; mode: "trash" | "purge" } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);

  const all = useMemo<ContentRow[] | null>(() => {
    if (!resources.data || !papers.data) return null;
    const files: ContentRow[] = resources.data.map((item) => ({
      id: item.id,
      kind: "resource",
      title: item.title,
      detail: [item.course_code, categoryLabel(item.category)].filter(Boolean).join(", "),
      status: item.status === "deleted" ? "deleted" : "active",
      size: Number(item.file_size) || 0,
      downloads: item.download_count ?? 0,
      uploadedBy: item.uploaded_by,
      createdAt: item.created_at,
    }));
    const exams: ContentRow[] = papers.data.map((item) => ({
      id: item.id,
      kind: "paper",
      title: paperTitle(item),
      detail: [item.subject, item.semester ? `semester ${item.semester}` : ""].filter(Boolean).join(", "),
      status: item.status === "deleted" ? "deleted" : "active",
      size: Number(item.file_size) || 0,
      downloads: item.download_count ?? 0,
      uploadedBy: item.uploaded_by,
      createdAt: item.created_at,
    }));
    return [...files, ...exams].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [resources.data, papers.data]);

  const rows = useMemo(() => {
    if (!all) return null;
    const query = search.trim().toLowerCase();
    return all.filter((row) => {
      if (type !== "all" && row.kind !== type) return false;
      if (status !== "all" && row.status !== status) return false;
      if (!query) return true;
      return row.title.toLowerCase().includes(query) || row.detail.toLowerCase().includes(query);
    });
  }, [all, search, type, status]);

  const trashCount = all?.filter((row) => row.status === "deleted").length ?? 0;
  const filtered = search.trim() !== "" || type !== "all" || status !== "all";

  const tableOf = (kind: Kind) => (kind === "resource" ? "resources" : "exam_papers");
  const nameOf = (kind: Kind) => (kind === "resource" ? "file" : "paper");

  const patch = (row: ContentRow, next: "active" | "deleted" | null) => {
    const apply = <T extends { id: string; status?: "active" | "deleted" }>(list: T[]) =>
      next === null ? list.filter((item) => item.id !== row.id) : list.map((item) => (item.id === row.id ? { ...item, status: next } : item));
    if (row.kind === "resource") resources.set(apply);
    else papers.set(apply);
  };

  const setStatusOf = async (row: ContentRow, next: "active" | "deleted") => {
    setBusyId(row.id);
    const { error } = await supabase.from(tableOf(row.kind)).update({ status: next }).eq("id", row.id);
    setBusyId(null);
    if (error) {
      toast.error(`Couldn't ${next === "deleted" ? "delete" : "restore"} ${row.title}.`, { description: error.message });
      return false;
    }
    patch(row, next);
    toast(next === "deleted" ? `Moved ${row.title} to the trash.` : `Restored ${row.title}.`);
    await logAdminAction(next === "deleted" ? "trash_content" : "restore_content", row.kind, row.id, { title: row.title });
    return true;
  };

  const purge = async (row: ContentRow) => {
    setBusyId(row.id);
    const { error } = await supabase.from(tableOf(row.kind)).delete().eq("id", row.id);
    setBusyId(null);
    if (error) {
      toast.error(`Couldn't delete ${row.title}.`, { description: error.message });
      return false;
    }
    setLeaving(row.id);
    await settle();
    setLeaving(null);
    patch(row, null);
    toast(`Deleted ${row.title} for good.`);
    await logAdminAction("delete_content", row.kind, row.id, { title: row.title });
    return true;
  };

  const confirm = async () => {
    if (!pending) return;
    const done = pending.mode === "trash" ? await setStatusOf(pending.row, "deleted") : await purge(pending.row);
    if (done) setPending(null);
  };

  const clear = () => {
    setSearch("");
    setType("all");
    setStatus("all");
  };

  const uploader = (row: ContentRow) => people.get(row.uploadedBy)?.name;

  const actions = (row: ContentRow, compact?: boolean) => {
    const busy = busyId === row.id || leaving === row.id;
    const variant = compact ? "text" : undefined;
    if (row.status === "deleted") {
      return (
        <span className={cn("flex items-center justify-end", compact ? "gap-5" : "gap-1")}>
          <Button variant={variant ?? "secondary"} size="sm" onClick={() => void setStatusOf(row, "active")} disabled={busy} aria-label={`Restore ${row.title}`}>
            Restore
          </Button>
          <Button
            variant={variant ?? "danger-ghost"}
            size="sm"
            onClick={() => setPending({ row, mode: "purge" })}
            disabled={busy}
            aria-label={`Delete ${row.title} for good`}
            className={compact ? "text-[var(--negative)]" : undefined}
          >
            Delete for good
          </Button>
        </span>
      );
    }
    return (
      <Button
        variant={variant ?? "danger-ghost"}
        size="sm"
        onClick={() => setPending({ row, mode: "trash" })}
        disabled={busy}
        aria-label={`Delete ${row.title}`}
        className={compact ? "text-[var(--negative)]" : undefined}
      >
        Delete
      </Button>
    );
  };

  return (
    <section aria-labelledby="admin-content">
      <BlockHead
        title="Files and papers"
        id="admin-content"
        meta={all ? [plural(all.length - trashCount, "live file"), trashCount ? `${int(trashCount)} in the trash` : ""].filter(Boolean).join(", ") : undefined}
      />

      <div className="mb-3 grid grid-cols-2 gap-2 @min-[640px]:flex @min-[640px]:flex-wrap @min-[640px]:items-center">
        <SearchField
          value={search}
          onChange={setSearch}
          label="Search files and papers"
          placeholder="Title, course or subject"
          className="col-span-2 @min-[640px]:w-72 @min-[640px]:flex-none"
        />
        <Select value={type} onChange={(event) => setType(event.target.value as TypeFilter)} aria-label="Type" wrapperClassName="@min-[640px]:w-44">
          <option value="all">Files and papers</option>
          <option value="resource">Vault files</option>
          <option value="paper">Past papers</option>
        </Select>
        <Select value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)} aria-label="Status" wrapperClassName="@min-[640px]:w-44">
          <option value="all">Live and trash</option>
          <option value="active">Live</option>
          <option value="deleted">In the trash</option>
        </Select>
      </div>

      {resources.error || papers.error ? (
        <SourceError
          source={{
            error: true,
            loading: false,
            updatedAt: resources.updatedAt ?? papers.updatedAt,
            retry: () => {
              if (resources.error) resources.retry();
              if (papers.error) papers.retry();
            },
          }}
          what={resources.error && papers.error ? "files and papers" : resources.error ? "Vault files" : "past papers"}
          className="mb-3"
        />
      ) : null}

      {!rows && !resources.error && !papers.error ? <RulesSkeleton count={5} label="Loading files and papers" disc={false} /> : null}

      {rows && !rows.length ? (
        filtered ? (
          <EmptyState
            title={status === "deleted" && !search.trim() ? "The trash is empty." : "Nothing matches these filters."}
            action={
              <Button variant="secondary" size="sm" onClick={clear}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState title="No files or papers yet." />
        )
      ) : null}

      {rows && rows.length ? (
        <>
          <div className="hidden @min-[640px]:block">
            <table>
              <thead>
                <tr>
                  <th scope="col">Title</th>
                  <th scope="col" className="hidden @min-[900px]:table-cell">
                    Uploaded by
                  </th>
                  <th scope="col" className="n hidden @min-[900px]:table-cell">
                    Size
                  </th>
                  <th scope="col" className="n">
                    Downloads
                  </th>
                  <th scope="col" className="n">
                    Added
                  </th>
                  <th scope="col" className="n">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const busy = busyId === row.id;
                  return (
                    <tr
                      key={`${row.kind}-${row.id}`}
                      aria-busy={busy || undefined}
                      className={cn("transition-opacity duration-[var(--t-ui)] ease-[var(--ease-out)]", leaving === row.id && "opacity-0", busy && "opacity-50")}
                    >
                      <td className="w-full max-w-0 py-0">
                        <span className="flex min-h-[var(--row-height)] flex-col justify-center">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className={cn("truncate text-sm font-medium", row.status === "deleted" ? "text-[var(--muted)]" : "text-[var(--text)]")}>{row.title}</span>
                            {row.status === "deleted" ? <Badge>In the trash</Badge> : null}
                          </span>
                          <span className="block truncate text-xs text-[var(--muted)]">
                            {[row.kind === "resource" ? "Vault" : "Past papers", row.detail].filter(Boolean).join(", ")}
                          </span>
                        </span>
                      </td>
                      <td className="hidden truncate text-[var(--muted)] @min-[900px]:table-cell">{uploader(row) ?? <Missing label="Unknown" />}</td>
                      <td className="n hidden whitespace-nowrap tabular text-[var(--text)] @min-[900px]:table-cell">
                        {row.size ? formatBytes(row.size) : <Missing label="No size" />}
                      </td>
                      <td className="n tabular text-[var(--text)]">{int(row.downloads)}</td>
                      <td className="n whitespace-nowrap text-[var(--muted)]">
                        <time dateTime={row.createdAt}>{timeAgo(row.createdAt)}</time>
                      </td>
                      <td className="n py-0">{actions(row)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="border-t border-[var(--border)] @min-[640px]:hidden" aria-label="Files and papers">
            {rows.map((row) => (
              <li key={`${row.kind}-${row.id}`}>
                <Collapse open={leaving !== row.id} gap={false}>
                  <div className={cn("border-b border-[var(--rule)] pt-3", busyId === row.id && "opacity-50")}>
                    <p className="flex items-baseline justify-between gap-3 text-sm">
                      <span className={cn("truncate font-medium", row.status === "deleted" ? "text-[var(--muted)]" : "text-[var(--text)]")}>{row.title}</span>
                      <span className="shrink-0 tabular text-[var(--text)]">{int(row.downloads)}</span>
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted)]">
                      <span>{[row.kind === "resource" ? "Vault" : "Past papers", row.size ? formatBytes(row.size) : "", timeAgo(row.createdAt)].filter(Boolean).join(", ")}</span>
                      {row.status === "deleted" ? <Badge>In the trash</Badge> : null}
                    </p>
                    <div className="-mt-0.5 flex justify-start">{actions(row, true)}</div>
                  </div>
                </Collapse>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <ConfirmDialog
        open={pending !== null}
        onClose={() => (busyId ? undefined : setPending(null))}
        onConfirm={() => void confirm()}
        loading={pending !== null && busyId === pending.row.id}
        title={pending ? (pending.mode === "trash" ? `Delete ${pending.row.title}?` : `Delete ${pending.row.title} for good?`) : "Delete"}
        description={
          pending
            ? pending.mode === "trash"
              ? `The ${nameOf(pending.row.kind)} moves to the trash and disappears for students. You can restore it here.`
              : `The ${nameOf(pending.row.kind)}, its comments and its stars are removed. This can't be undone.`
            : ""
        }
        confirmLabel={pending?.mode === "purge" ? "Delete for good" : "Delete"}
      />
    </section>
  );
}
