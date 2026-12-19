"use client";

import { useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronRight, Folder, FolderOpen, FolderPlus, Inbox, MoreVertical, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FieldError, Input, Label } from "@/components/ui/Input";
import { MenuItem, Popover } from "@/components/ui/Menu";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { UNFILED, type LibraryTree, type TreeCourse, type TreeFolder } from "./useLibrary";
import { supabase } from "@/lib/supabase";
import type { LibraryKind } from "@/lib/library";
import type { Profile } from "@/lib/types";
import { cn } from "@/lib/utils";

const filesLabel = (count: number) => `${count} ${count === 1 ? "file" : "files"}`;

/* ═══ The course folders ════════════════════════════════════════════════════ */

/** Every course with files, grouped by semester, as folders. */
export function FolderGrid({
  tree,
  error,
  semester,
  onOpen,
}: {
  tree: LibraryTree | null;
  error: string | null;
  semester: number | null;
  onOpen: (course: string) => void;
}) {
  const groups = useMemo(() => {
    const courses = (tree?.courses ?? []).filter((course) => !semester || course.semester === semester);
    const map = new Map<string, TreeCourse[]>();
    for (const course of courses) {
      const key = course.semester ? `Semester ${course.semester}` : "Any semester";
      map.set(key, [...(map.get(key) ?? []), course]);
    }
    return [...map.entries()];
  }, [tree, semester]);

  if (error) return <p className="rounded-[var(--radius-inner)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted)]">{error}</p>;
  if (!tree) {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => (
          <span key={index} className="h-[4.5rem] animate-skeleton rounded-[var(--radius-inner)] bg-[var(--surface)]" />
        ))}
      </div>
    );
  }
  if (!groups.length && !tree.unfiled) {
    return (
      <p className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] px-6 py-12 text-center text-sm text-[var(--muted)]">
        {semester ? `No course folders for semester ${semester} yet.` : "No course folders yet. Every upload is filed under its course."}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {groups.map(([label, courses]) => (
        <section key={label} aria-label={label}>
          <h2 className="mb-2 px-1 text-xs font-medium text-[var(--muted)]">{label}</h2>
          <ul className="stagger grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
            {courses.map((course) => (
              <li key={course.code}>
                <button
                  type="button"
                  onClick={() => onOpen(course.code)}
                  className="pressable flex w-full items-center gap-3 rounded-[var(--radius-inner)] bg-[var(--surface)] px-4 py-3.5 text-left hover:bg-[var(--hover)]"
                >
                  <Folder size={22} className="shrink-0 text-[var(--muted)]" fill="currentColor" fillOpacity={0.15} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-[var(--text)]">{course.code}</span>
                    <span className="block truncate text-xs text-[var(--muted)]">
                      {course.name !== course.code ? `${course.name} · ` : ""}
                      {filesLabel(course.files)}
                      {course.folders.length ? ` · ${course.folders.length} ${course.folders.length === 1 ? "folder" : "folders"}` : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {tree.unfiled ? (
        <section aria-label="Not filed">
          <h2 className="mb-2 px-1 text-xs font-medium text-[var(--muted)]">Not filed under a course</h2>
          <button
            type="button"
            onClick={() => onOpen(UNFILED)}
            className="pressable flex w-full max-w-xs items-center gap-3 rounded-[var(--radius-inner)] bg-[var(--surface)] px-4 py-3.5 text-left hover:bg-[var(--hover)]"
          >
            <Inbox size={22} className="shrink-0 text-[var(--muted)]" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-[var(--text)]">Unfiled</span>
              <span className="block text-xs text-[var(--muted)]">{filesLabel(tree.unfiled)}. Move them into a course.</span>
            </span>
          </button>
        </section>
      ) : null}
    </div>
  );
}

/* ═══ Inside a course ═══════════════════════════════════════════════════════ */

/** Where you are (All courses › CY1020 › Tutorials) and, at the course's top level, its folders. */
export function CourseBar({
  kind,
  tree,
  courseCode,
  folderId,
  profile,
  onGo,
  onChanged,
}: {
  kind: LibraryKind;
  tree: LibraryTree | null;
  courseCode: string;
  folderId: string | null;
  profile: Profile;
  onGo: (course: string | null, folder?: string | null) => void;
  onChanged: () => void;
}) {
  const course = tree?.courses.find((candidate) => candidate.code === courseCode) ?? null;
  const folder = folderId ? (course?.folders.find((candidate) => candidate.id === folderId) ?? null) : null;
  const [naming, setNaming] = useState<{ mode: "new" } | { mode: "rename"; folder: TreeFolder } | null>(null);
  const [removing, setRemoving] = useState<TreeFolder | null>(null);
  const [busy, setBusy] = useState(false);
  const canManage = (target: TreeFolder) => target.created_by === profile.id || profile.role === "admin";
  const unfiled = courseCode === UNFILED;

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    const { error } = await supabase.from("library_folders").delete().eq("id", removing.id);
    setBusy(false);
    if (error) return toast.error(`Couldn't delete the folder: ${error.message}`);
    toast.success(`Deleted “${removing.name}”. Its files are back in ${courseCode}.`);
    if (folderId === removing.id) onGo(courseCode, null);
    setRemoving(null);
    onChanged();
  };

  return (
    <div className="mb-3">
      <nav aria-label="Folder path" className="flex min-w-0 flex-wrap items-center gap-0.5 text-sm">
        <button type="button" onClick={() => onGo(null)} className="rounded-[var(--radius-sm)] px-2 py-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
          All courses
        </button>
        <ChevronRight size={15} className="shrink-0 text-[var(--faint)]" aria-hidden="true" />
        {folder ? (
          <>
            <button type="button" onClick={() => onGo(courseCode, null)} className="rounded-[var(--radius-sm)] px-2 py-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
              {courseCode}
            </button>
            <ChevronRight size={15} className="shrink-0 text-[var(--faint)]" aria-hidden="true" />
            <span aria-current="page" className="truncate px-2 py-1.5 font-medium text-[var(--text)]">
              {folder.name}
            </span>
          </>
        ) : (
          <span aria-current="page" className="truncate px-2 py-1.5 font-medium text-[var(--text)]">
            {unfiled ? "Unfiled" : course && course.name !== course.code ? `${course.code} ${course.name}` : courseCode}
          </span>
        )}
      </nav>

      {!folder && !unfiled ? (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label={`Folders in ${courseCode}`}>
          {(course?.folders ?? []).map((item) => (
            <li key={item.id} className="group relative">
              <button
                type="button"
                onClick={() => onGo(courseCode, item.id)}
                className={cn("pressable flex h-11 items-center gap-2 rounded-[var(--radius-md)] bg-[var(--surface)] pl-3 text-sm text-[var(--text)] hover:bg-[var(--hover)]", canManage(item) ? "pr-10" : "pr-4")}
              >
                <FolderOpen size={17} className="text-[var(--muted)]" aria-hidden="true" />
                <span className="max-w-[12rem] truncate">{item.name}</span>
                <span className="tabular text-xs text-[var(--muted)]">{item.files}</span>
              </button>
              {canManage(item) ? (
                <Popover
                  align="end"
                  className="absolute right-1 top-1/2 -translate-y-1/2"
                  label={`Folder ${item.name}`}
                  trigger={({ open, toggle }) => (
                    <button
                      type="button"
                      data-popover-trigger
                      onClick={toggle}
                      aria-expanded={open}
                      aria-label={`More for folder ${item.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--ground)]"
                    >
                      <MoreVertical size={16} />
                    </button>
                  )}
                >
                  {(close) => (
                    <>
                      <MenuItem icon={<Pencil size={16} />} onSelect={() => (close(), setNaming({ mode: "rename", folder: item }))}>
                        Rename
                      </MenuItem>
                      <MenuItem icon={<Trash2 size={16} />} tone="danger" onSelect={() => (close(), setRemoving(item))}>
                        Delete folder
                      </MenuItem>
                    </>
                  )}
                </Popover>
              ) : null}
            </li>
          ))}
          <li>
            <Button variant="ghost" onClick={() => setNaming({ mode: "new" })} className="h-11">
              <FolderPlus size={17} /> New folder
            </Button>
          </li>
        </ul>
      ) : null}

      {naming ? (
        <FolderNameDialog
          key={naming.mode === "rename" ? naming.folder.id : "new"}
          kind={kind}
          courseCode={courseCode}
          folder={naming.mode === "rename" ? naming.folder : null}
          onClose={() => setNaming(null)}
          onSaved={() => {
            setNaming(null);
            onChanged();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={() => void remove()}
        loading={busy}
        title={removing ? `Delete the folder “${removing.name}”?` : ""}
        description={removing ? `Its ${filesLabel(removing.files)} stay in ${courseCode}, outside any folder. Only the folder goes.` : ""}
        confirmLabel="Delete folder"
      />
    </div>
  );
}

function FolderNameDialog({
  kind,
  courseCode,
  folder,
  onClose,
  onSaved,
}: {
  kind: LibraryKind;
  courseCode: string;
  folder: TreeFolder | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(folder?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean) return setError("Give the folder a name.");
    if (clean.length > 60) return setError("Keep it under 60 characters.");
    if (/[<>/\\]/.test(clean)) return setError("Names can't contain < > / or \\.");
    setSaving(true);
    const { error: saveError } = folder
      ? await supabase.from("library_folders").update({ name: clean }).eq("id", folder.id)
      : await supabase.from("library_folders").insert({ kind, course_code: courseCode, name: clean });
    setSaving(false);
    if (saveError) {
      return setError(/duplicate|unique/i.test(saveError.message) ? `${courseCode} already has a folder with that name.` : saveError.message);
    }
    toast.success(folder ? `Renamed to “${clean}”.` : `Made the folder “${clean}” in ${courseCode}.`);
    onSaved();
  };

  return (
    <Modal open onClose={onClose} title={folder ? "Rename folder" : `New folder in ${courseCode}`} maxWidth="sm">
      <form onSubmit={save} noValidate>
        <Label htmlFor={id}>Name</Label>
        <Input
          id={id}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          placeholder="e.g. Tutorials, Quiz 1, Lab manuals"
          maxLength={60}
          error={Boolean(error)}
          autoFocus
        />
        <FieldError>{error}</FieldError>
        <p className="mt-2 text-xs text-[var(--muted)]">Everyone in the department sees this folder and can file things in it.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {folder ? "Rename" : "Create"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
