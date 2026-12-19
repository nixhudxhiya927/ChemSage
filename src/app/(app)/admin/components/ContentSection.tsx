"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorBlock } from "@/components/ui/Feedback";
import { FieldError, Input, Label, Select, Textarea } from "@/components/ui/Input";
import { Missing, Segmented } from "@/components/ui/Kit";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import {
  EXAM_TYPES,
  FAMILY_LABEL,
  NOTE_CATEGORIES,
  SEMESTERS,
  categoryLabel,
  courseLabel,
  downloadsLabel,
  fileFamily,
  itemName,
  searchPattern,
  semesterLabel,
  storageLocation,
  type LibraryKind,
} from "@/lib/library";
import { openFileInNewTab } from "@/lib/files";
import { supabase } from "@/lib/supabase";
import type { ExamPaper, Profile, ResourceItem } from "@/lib/types";
import { cn, formatBytes, timeShort } from "@/lib/utils";
import { int, plural, type CourseRow, type LogAction, type Source } from "./adminData";
import { BlockHead, RowMenu, RulesSkeleton, SearchField } from "./shared";

type KindFilter = "all" | LibraryKind;
type SortKey = "newest" | "downloads" | "size";

type Entry = { kind: "paper"; item: ExamPaper } | { kind: "note"; item: ResourceItem };

const COLUMNS = "*, uploader:profiles!uploaded_by(id, name, roll_no)";
const STEP = 50;

const KIND_OPTIONS: Array<{ value: KindFilter; label: string }> = [
  { value: "all", label: "Everything" },
  { value: "paper", label: "Past papers" },
  { value: "note", label: "Vault files" },
];

interface ContentProps {
  me: Profile;
  courses: Source<CourseRow[]>;
  logAdminAction: LogAction;
  /** The database logs removals of other people's uploads; this reloads the audit log */
  onRemoved: () => void;
}

/**
 * Content: every past paper and Vault file in one list. Search reads the same `search` column
 * the libraries use. Edit corrects the filing (title, course, semester, type); Remove deletes
 * the file from storage and the row, and the uploader is told by a notification.
 */
export default function ContentSection({ me, courses, logAdminAction, onRemoved }: ContentProps) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [kind, setKindState] = useState<KindFilter>("all");
  const [semester, setSemesterState] = useState("all");
  const [sort, setSortState] = useState<SortKey>("newest");
  const [limit, setLimit] = useState(STEP);
  const [state, setState] = useState<{ rows: Entry[] | null; error: boolean; more: boolean }>({ rows: null, error: false, more: false });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [removing, setRemoving] = useState<Entry | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);

  // A new filter or order starts from the first page
  const setKind = (value: KindFilter) => {
    setKindState(value);
    setLimit(STEP);
  };
  const setSemester = (value: string) => {
    setSemesterState(value);
    setLimit(STEP);
  };
  const setSort = (value: SortKey) => {
    setSortState(value);
    setLimit(STEP);
  };

  useEffect(() => {
    // A new search starts from the first page
    const timer = window.setTimeout(() => {
      setDebounced(query.trim());
      setLimit(STEP);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let alive = true;
    const order = sort === "downloads" ? "download_count" : sort === "size" ? "file_size" : "created_at";
    const run = async (table: "exam_papers" | "resources") => {
      let request = supabase.from(table).select(COLUMNS).order(order, { ascending: false, nullsFirst: false }).limit(limit + 1);
      if (debounced.length >= 2) request = request.ilike("search", searchPattern(debounced));
      if (semester !== "all") request = request.eq("semester", Number(semester));
      const { data, error } = await request;
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown[];
    };
    (async () => {
      try {
        const [papers, notes] = await Promise.all([
          kind === "note" ? Promise.resolve([]) : run("exam_papers"),
          kind === "paper" ? Promise.resolve([]) : run("resources"),
        ]);
        const merged: Entry[] = [
          ...papers.map((item) => ({ kind: "paper" as const, item: item as ExamPaper })),
          ...notes.map((item) => ({ kind: "note" as const, item: item as ResourceItem })),
        ].sort((a, b) => {
          if (sort === "downloads") return (b.item.download_count ?? 0) - (a.item.download_count ?? 0);
          if (sort === "size") return (b.item.file_size ?? 0) - (a.item.file_size ?? 0);
          return b.item.created_at.localeCompare(a.item.created_at);
        });
        if (alive) setState({ rows: merged.slice(0, limit), error: false, more: papers.length > limit || notes.length > limit || merged.length > limit });
      } catch {
        if (alive) setState((current) => ({ ...current, error: true }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [debounced, kind, semester, sort, limit, attempt]);

  const courseNames = useMemo(() => new Map((courses.data ?? []).map((course) => [course.code, course])), [courses.data]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const rows = state.rows;
  const filtered = debounced !== "" || kind !== "all" || semester !== "all";

  const remove = async () => {
    const entry = removing;
    if (!entry) return;
    setRemoveBusy(true);
    const name = itemName(entry.kind, entry.item);
    const location = storageLocation(entry.item.file_url);
    if (location) {
      const { error: storageError } = await supabase.storage.from(location.bucket).remove([location.path]);
      if (storageError) toast.warning("The file stayed in storage.", { description: storageError.message });
    }
    const preview = entry.item.preview_url ? storageLocation(entry.item.preview_url) : null;
    if (preview) await supabase.storage.from(preview.bucket).remove([preview.path]);
    const table = entry.kind === "paper" ? "exam_papers" : "resources";
    const { error } = await supabase.from(table).delete().eq("id", entry.item.id);
    setRemoveBusy(false);
    if (error) {
      toast.error(`Couldn't remove ${name}.`, { description: error.message });
      return;
    }
    setState((current) => ({ ...current, rows: current.rows?.filter((row) => row.item.id !== entry.item.id) ?? null }));
    setRemoving(null);
    if (entry.item.uploaded_by === me.id) {
      // The database only logs removals of someone else's upload
      await logAdminAction("delete_content", table, entry.item.id, { title: entry.item.title });
      toast.success(`Removed ${name}.`);
    } else {
      toast.success(`Removed ${name}. ${entry.item.uploader?.name ?? "The uploader"} has been told.`);
      onRemoved();
    }
  };

  return (
    <section aria-labelledby="admin-content">
      <BlockHead title="Content" id="admin-content" meta={rows ? `${int(rows.length)}${state.more ? "+" : ""} shown` : undefined} />

      <div className="mb-4 flex flex-col gap-2 @min-[760px]:flex-row @min-[760px]:flex-wrap @min-[760px]:items-center">
        <SearchField value={query} onChange={setQuery} label="Search content" placeholder="Title, course code, faculty" className="@min-[760px]:w-80 @min-[760px]:flex-none" />
        <Segmented options={KIND_OPTIONS} value={kind} onChange={setKind} label="Kind" />
        <div className="grid grid-cols-2 gap-2 @min-[760px]:ml-auto @min-[760px]:flex">
          <Select value={semester} onChange={(event) => setSemester(event.target.value)} aria-label="Semester" wrapperClassName="@min-[760px]:w-40">
            <option value="all">Every semester</option>
            {SEMESTERS.map((value) => (
              <option key={value} value={String(value)}>
                {semesterLabel(value)}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} aria-label="Sort by" wrapperClassName="@min-[760px]:w-48">
            <option value="newest">Newest first</option>
            <option value="downloads">Most downloaded</option>
            <option value="size">Largest first</option>
          </Select>
        </div>
      </div>

      {state.error ? <ErrorBlock what="content" onRetry={retry} className="mb-3 min-h-11" /> : null}
      {!rows && !state.error ? <RulesSkeleton count={6} label="Loading content" disc={false} /> : null}

      {rows && !rows.length ? (
        filtered ? (
          <EmptyState
            title={debounced ? `Nothing matches "${debounced}".` : "Nothing matches these filters."}
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setKind("all");
                  setSemester("all");
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState title="Nothing has been uploaded yet." />
        )
      ) : null}

      {rows && rows.length ? (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">File</th>
                  <th scope="col" className="hidden @min-[760px]:table-cell">
                    Uploaded by
                  </th>
                  <th scope="col" className="n hidden @min-[640px]:table-cell">
                    Downloads
                  </th>
                  <th scope="col" className="n hidden @min-[900px]:table-cell">
                    Size
                  </th>
                  <th scope="col" className="n">
                    Added
                  </th>
                  <th scope="col" className="w-14">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="stagger">
                {rows.map((entry) => (
                  <ContentRow
                    key={`${entry.kind}-${entry.item.id}`}
                    entry={entry}
                    course={entry.item.course_code ? courseNames.get(entry.item.course_code) : undefined}
                    onEdit={() => setEditing(entry)}
                    onRemove={() => setRemoving(entry)}
                  />
                ))}
              </tbody>
            </table>
          </div>
          {state.more ? (
            <Button variant="secondary" size="sm" onClick={() => setLimit((current) => current + STEP)} className="mt-4">
              Show more
            </Button>
          ) : null}
        </>
      ) : null}

      <EditDialog
        entry={editing}
        courses={courses.data ?? []}
        onClose={() => setEditing(null)}
        onSaved={(next) => {
          setState((current) => ({ ...current, rows: current.rows?.map((row) => (row.item.id === next.item.id ? next : row)) ?? null }));
          void logAdminAction("edit_content", next.kind === "paper" ? "exam_papers" : "resources", next.item.id, { title: next.item.title });
        }}
      />

      <ConfirmDialog
        open={removing !== null}
        onClose={() => (removeBusy ? undefined : setRemoving(null))}
        onConfirm={() => void remove()}
        loading={removeBusy}
        title={removing ? `Remove ${itemName(removing.kind, removing.item)}?` : "Remove"}
        description={
          removing
            ? `The file is deleted from storage and disappears from ${removing.kind === "paper" ? "Past Papers" : "the Resource Vault"} for everyone${
                removing.item.uploaded_by !== me.id ? `. ${removing.item.uploader?.name ?? "The uploader"} gets a notification saying an admin removed it` : ""
              }. This can't be undone.`
            : ""
        }
        confirmLabel="Remove"
      />
    </section>
  );
}

/* ─── One row ──────────────────────────────────────────────────────────────── */

function ContentRow({ entry, course, onEdit, onRemove }: { entry: Entry; course?: CourseRow; onEdit: () => void; onRemove: () => void }) {
  const { kind, item } = entry;
  const family = fileFamily(item.file_type, item.file_url);
  const meta =
    kind === "paper"
      ? [entry.item.exam_type, entry.item.year, course ? courseLabel(course) : entry.item.course_code, semesterLabel(item.semester, true)]
      : [categoryLabel(entry.item.category), course ? courseLabel(course) : entry.item.course_code, semesterLabel(item.semester, true)];
  return (
    <tr>
      <td>
        <span className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className={cn(
              "flex h-8 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)] px-1.5 text-[10px] font-semibold uppercase tracking-wide",
              kind === "paper" ? "bg-[var(--pill-accent-bg)] text-[var(--pill-accent-ink)]" : "bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]",
            )}
          >
            {kind === "paper" ? "Paper" : FAMILY_LABEL[family]}
          </span>
          <span className="min-w-0">
            <button
              type="button"
              onClick={() => void openFileInNewTab(kind, item.id, item.file_url)}
              className="block max-w-[28rem] truncate text-left text-sm font-medium text-[var(--text)] hover:text-[var(--accent-ink)] hover:underline"
            >
              {item.title}
            </button>
            <span className="sub max-w-[28rem] truncate">{meta.filter(Boolean).join(" · ")}</span>
          </span>
        </span>
      </td>
      <td className="hidden @min-[760px]:table-cell">
        {item.uploader ? (
          <Link href={`/profile/${item.uploader.id}`} className="block truncate text-sm text-[var(--text)] hover:underline">
            {item.uploader.name}
            <span className="sub tabular">{item.uploader.roll_no}</span>
          </Link>
        ) : (
          <Missing label="Unknown uploader" />
        )}
      </td>
      <td className="n hidden tabular text-[var(--text)] @min-[640px]:table-cell" title={downloadsLabel(item.download_count ?? 0)}>
        {int(item.download_count ?? 0)}
      </td>
      <td className="n hidden tabular text-[var(--muted)] @min-[900px]:table-cell">{item.file_size ? formatBytes(item.file_size) : <Missing label="Unknown size" />}</td>
      <td className="n whitespace-nowrap text-[var(--muted)]">
        <time dateTime={item.created_at}>{timeShort(item.created_at)}</time>
      </td>
      <td className="py-0 pr-0">
        <RowMenu
          label={`Actions for ${item.title}`}
          items={[
            { label: "Open file", icon: ExternalLink, onSelect: () => void openFileInNewTab(kind, item.id, item.file_url) },
            { label: "Edit details", icon: Pencil, onSelect: onEdit },
            { label: "Remove", icon: Trash2, danger: true, onSelect: onRemove },
          ]}
        />
      </td>
    </tr>
  );
}

/* ─── Edit the filing ──────────────────────────────────────────────────────── */

type Draft = {
  title: string;
  course_code: string;
  semester: string;
  faculty: string;
  exam_type: string;
  year: string;
  category: string;
  description: string;
};

function draftOf(entry: Entry): Draft {
  const item = entry.item;
  return {
    title: item.title,
    course_code: item.course_code ?? "",
    semester: item.semester ? String(item.semester) : "",
    faculty: item.faculty ?? "",
    exam_type: entry.kind === "paper" ? entry.item.exam_type : "",
    year: entry.kind === "paper" ? String(entry.item.year) : "",
    category: entry.kind === "note" ? entry.item.category : "",
    description: entry.kind === "note" ? entry.item.description ?? "" : "",
  };
}

const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 25 }, (_, index) => THIS_YEAR - index);

function EditDialog({
  entry,
  courses,
  onClose,
  onSaved,
}: {
  entry: Entry | null;
  courses: CourseRow[];
  onClose: () => void;
  onSaved: (entry: Entry) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [openedFor, setOpenedFor] = useState<Entry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (entry && openedFor !== entry) {
    setOpenedFor(entry);
    setDraft(draftOf(entry));
    setError(null);
  }
  if (!entry && openedFor) setOpenedFor(null);

  const set = (key: keyof Draft) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setDraft((current) => (current ? { ...current, [key]: event.target.value } : current));

  const sortedCourses = useMemo(() => [...courses].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })), [courses]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!entry || !draft) return;
    const title = draft.title.trim().replace(/\s+/g, " ");
    if (title.length < 2) {
      setError("Give it a title of at least two characters.");
      return;
    }
    const common = {
      title,
      course_code: draft.course_code || null,
      semester: draft.semester ? Number(draft.semester) : null,
      faculty: draft.faculty.trim() || null,
    };
    const patch =
      entry.kind === "paper"
        ? { ...common, exam_type: draft.exam_type, year: Number(draft.year) }
        : { ...common, category: draft.category, description: draft.description.trim() || null };
    setSaving(true);
    setError(null);
    const table = entry.kind === "paper" ? "exam_papers" : "resources";
    const { data, error: saveError } = await supabase.from(table).update(patch).eq("id", entry.item.id).select(COLUMNS).single();
    setSaving(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    const next = { kind: entry.kind, item: { ...entry.item, ...(data as object) } } as Entry;
    onSaved(next);
    toast.success(`Saved ${itemName(next.kind, next.item)}.`);
    onClose();
  };

  return (
    <Modal open={entry !== null} onClose={() => (saving ? undefined : onClose())} title={entry?.kind === "paper" ? "Edit past paper" : "Edit Vault file"} maxWidth="lg">
      {entry && draft ? (
        <form onSubmit={(event) => void save(event)} className="grid grid-cols-2 gap-4" noValidate>
          <div className="col-span-2">
            <Label htmlFor="content-title">Title</Label>
            <Input id="content-title" value={draft.title} onChange={set("title")} required />
          </div>
          <div className="col-span-2">
            <Label htmlFor="content-course">Course</Label>
            <Select id="content-course" value={draft.course_code} onChange={set("course_code")}>
              <option value="">No course</option>
              {sortedCourses.map((course) => (
                <option key={course.code} value={course.code}>
                  {courseLabel(course)}
                </option>
              ))}
            </Select>
          </div>
          {entry.kind === "paper" ? (
            <>
              <div>
                <Label htmlFor="content-type">Exam</Label>
                <Select id="content-type" value={draft.exam_type} onChange={set("exam_type")}>
                  {EXAM_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="content-year">Year</Label>
                <Select id="content-year" value={draft.year} onChange={set("year")}>
                  {[...new Set([Number(draft.year), ...YEARS])].sort((a, b) => b - a).map((year) => (
                    <option key={year} value={String(year)}>
                      {year}
                    </option>
                  ))}
                </Select>
              </div>
            </>
          ) : (
            <div className="col-span-2 sm:col-span-1">
              <Label htmlFor="content-category">Type</Label>
              <Select id="content-category" value={draft.category} onChange={set("category")}>
                {NOTE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {categoryLabel(category)}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className={entry.kind === "note" ? "col-span-2 sm:col-span-1" : undefined}>
            <Label htmlFor="content-semester">Semester</Label>
            <Select id="content-semester" value={draft.semester} onChange={set("semester")}>
              <option value="">Not set</option>
              {SEMESTERS.map((value) => (
                <option key={value} value={String(value)}>
                  {semesterLabel(value)}
                </option>
              ))}
            </Select>
          </div>
          <div className={entry.kind === "paper" ? undefined : "col-span-2"}>
            <Label htmlFor="content-faculty">Faculty</Label>
            <Input id="content-faculty" value={draft.faculty} onChange={set("faculty")} placeholder="Optional" />
          </div>
          {entry.kind === "note" ? (
            <div className="col-span-2">
              <Label htmlFor="content-description">Description</Label>
              <Textarea id="content-description" rows={3} value={draft.description} onChange={set("description")} placeholder="Optional" />
            </div>
          ) : null}
          <div className="col-span-2">
            <FieldError>{error}</FieldError>
            <p className="text-xs text-[var(--muted)]">{`Uploaded by ${entry.item.uploader?.name ?? "a member"}, ${plural(entry.item.download_count ?? 0, "download")}.`}</p>
          </div>
          <div className="col-span-2 flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Save
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}
