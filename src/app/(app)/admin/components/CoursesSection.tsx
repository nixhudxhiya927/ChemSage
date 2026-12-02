"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { FieldError, Input, Label, Select } from "@/components/ui/Input";
import { Missing } from "@/components/ui/Kit";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { COURSE_CODE_PATTERN, SEMESTERS, normaliseCode, semesterLabel } from "@/lib/library";
import { supabase } from "@/lib/supabase";
import { int, plural, usage, type CourseRow, type LogAction, type Source } from "./adminData";
import { BlockHead, RowMenu, RulesSkeleton, SearchField, SourceError } from "./shared";

interface CoursesProps {
  courses: Source<CourseRow[]>;
  logAdminAction: LogAction;
}

type Draft = { code: string; name: string; semester: string };
const EMPTY: Draft = { code: "", name: "", semester: "" };

/**
 * Courses: the catalogue Past Papers and the Vault file under. Members add a course when they
 * upload something for a code that is not listed yet; here an admin gives it a proper name and
 * semester, merges a mistyped code by renaming it (every file follows), or removes it (its files
 * stay, just without a course).
 */
export default function CoursesSection({ courses, logAdminAction }: CoursesProps) {
  const [search, setSearch] = useState("");
  const [semester, setSemester] = useState("all");
  const [editing, setEditing] = useState<CourseRow | "new" | null>(null);
  const [removing, setRemoving] = useState<CourseRow | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);

  const rows = useMemo(() => {
    if (!courses.data) return null;
    const query = search.trim().toLowerCase();
    return courses.data
      .filter((course) => {
        if (semester === "none" && course.semester != null) return false;
        if (semester !== "all" && semester !== "none" && String(course.semester) !== semester) return false;
        if (!query) return true;
        return course.code.toLowerCase().includes(query) || course.name.toLowerCase().includes(query);
      })
      .sort((a, b) => (a.semester ?? 99) - (b.semester ?? 99) || a.code.localeCompare(b.code, undefined, { numeric: true }));
  }, [courses.data, search, semester]);

  const unnamed = courses.data?.filter((course) => course.name === course.code || course.semester == null).length ?? 0;
  const filtered = search.trim() !== "" || semester !== "all";

  const remove = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    const { error } = await supabase.from("courses").delete().eq("code", removing.code);
    setRemoveBusy(false);
    if (error) {
      toast.error(`Couldn't remove ${removing.code}.`, { description: error.message });
      return;
    }
    courses.set((current) => current.filter((course) => course.code !== removing.code));
    toast.success(`Removed ${removing.code}.`);
    await logAdminAction("delete_course", "course", removing.code, { code: removing.code, name: removing.name });
    setRemoving(null);
  };

  return (
    <section aria-labelledby="admin-courses">
      <BlockHead
        title="Course catalogue"
        id="admin-courses"
        meta={rows ? (filtered ? `${int(rows.length)} of ${int(courses.data?.length ?? 0)}` : plural(rows.length, "course")) : undefined}
      >
        <Button variant="primary" onClick={() => setEditing("new")}>
          <Plus size={16} aria-hidden="true" />
          Add course
        </Button>
      </BlockHead>

      {unnamed ? (
        <p className="mb-4 rounded-[var(--radius-inner)] bg-[var(--pill-accent-bg)] px-4 py-3 text-sm text-[var(--pill-accent-ink)]">
          {`${plural(unnamed, "course")} still ${unnamed === 1 ? "needs" : "need"} a name or a semester. Members see the code alone until you add one.`}
        </p>
      ) : null}

      <div className="mb-3 grid grid-cols-2 gap-2 @min-[640px]:flex @min-[640px]:items-center">
        <SearchField value={search} onChange={setSearch} label="Search courses" placeholder="Code or name" className="col-span-2 @min-[640px]:w-72 @min-[640px]:flex-none" />
        <Select value={semester} onChange={(event) => setSemester(event.target.value)} aria-label="Semester" wrapperClassName="col-span-2 @min-[640px]:w-48">
          <option value="all">Every semester</option>
          {SEMESTERS.map((value) => (
            <option key={value} value={String(value)}>
              {semesterLabel(value)}
            </option>
          ))}
          <option value="none">No semester set</option>
        </Select>
      </div>

      <SourceError source={courses} what="the course catalogue" className="mb-3" />
      {!rows && !courses.error ? <RulesSkeleton count={5} label="Loading courses" disc={false} /> : null}

      {rows && !rows.length ? (
        filtered ? (
          <EmptyState
            title="No course matches."
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setSemester("all");
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState title="No courses yet." description="Add the department's courses so uploads file under them." />
        )
      ) : null}

      {rows && rows.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Course</th>
                <th scope="col" className="hidden @min-[640px]:table-cell">
                  Semester
                </th>
                <th scope="col" className="n">
                  Papers
                </th>
                <th scope="col" className="n">
                  Vault files
                </th>
                <th scope="col" className="w-14">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((course) => {
                const used = usage(course);
                return (
                  <tr key={course.code}>
                    <td>
                      <span className="block text-sm font-medium text-[var(--text)] tabular">{course.code}</span>
                      <span className="sub truncate">
                        {course.name !== course.code ? course.name : <span className="italic">No name yet</span>}
                        <span className="@min-[640px]:hidden">{course.semester ? `, ${semesterLabel(course.semester)}` : ""}</span>
                      </span>
                    </td>
                    <td className="hidden text-[var(--muted)] @min-[640px]:table-cell">
                      {course.semester ? semesterLabel(course.semester) : <Missing label="Not set" />}
                    </td>
                    <td className="n tabular text-[var(--text)]">{int(used.papers)}</td>
                    <td className="n tabular text-[var(--text)]">{int(used.notes)}</td>
                    <td className="py-0 pr-0">
                      <RowMenu
                        label={`Actions for ${course.code}`}
                        items={[
                          { label: "Edit", icon: Pencil, onSelect: () => setEditing(course) },
                          { label: "Remove", icon: Trash2, danger: true, onSelect: () => setRemoving(course) },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <CourseDialog
        target={editing}
        existing={courses.data ?? []}
        onClose={() => setEditing(null)}
        onSaved={(saved, previous) => {
          courses.set((current) => {
            const others = current.filter((course) => course.code !== (previous ?? saved.code));
            const before = current.find((course) => course.code === previous);
            return [...others, { ...before, ...saved }];
          });
          void logAdminAction(previous ? "update_course" : "create_course", "course", saved.code, { code: saved.code, name: saved.name, previous: previous ?? undefined });
        }}
      />

      <ConfirmDialog
        open={removing !== null}
        onClose={() => (removeBusy ? undefined : setRemoving(null))}
        onConfirm={() => void remove()}
        loading={removeBusy}
        title={removing ? `Remove ${removing.code}?` : "Remove course"}
        description={
          removing
            ? usage(removing).total
              ? `${plural(usage(removing).total, "file")} filed under ${removing.code} stay in the library, without a course. To merge a mistyped code instead, edit it and change the code.`
              : `${removing.code} has no files filed under it.`
            : ""
        }
        confirmLabel="Remove"
      />
    </section>
  );
}

/* ─── Add or edit one course ───────────────────────────────────────────────── */

function CourseDialog({
  target,
  existing,
  onClose,
  onSaved,
}: {
  target: CourseRow | "new" | null;
  existing: CourseRow[];
  onClose: () => void;
  onSaved: (course: CourseRow, previous: string | null) => void;
}) {
  const open = target !== null;
  const original = target && target !== "new" ? target : null;
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [openedFor, setOpenedFor] = useState<CourseRow | "new" | null>(null);

  // Reset the form each time the dialog opens for a different course
  if (open && openedFor !== target) {
    setOpenedFor(target);
    setError(null);
    setDraft(
      original
        ? { code: original.code, name: original.name === original.code ? "" : original.name, semester: original.semester ? String(original.semester) : "" }
        : EMPTY,
    );
  }
  if (!open && openedFor !== null) setOpenedFor(null);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const code = normaliseCode(draft.code);
    const name = draft.name.trim().replace(/\s+/g, " ");
    if (!COURSE_CODE_PATTERN.test(code)) {
      setError("Use a course code like CY1020: two to four letters, then three or four digits.");
      return;
    }
    if (name.length < 2) {
      setError("Give the course its name, for example Organic Chemistry I.");
      return;
    }
    if (code !== original?.code && existing.some((course) => course.code === code)) {
      setError(`${code} is already in the catalogue.`);
      return;
    }
    setSaving(true);
    setError(null);
    const row = { code, name, semester: draft.semester ? Number(draft.semester) : null };
    const { data, error: saveError } = original
      ? await supabase.from("courses").update(row).eq("code", original.code).select("*").single()
      : await supabase.from("courses").insert(row).select("*").single();
    setSaving(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    onSaved({ ...(original ?? {}), ...(data as CourseRow) }, original?.code ?? null);
    toast.success(original ? (original.code !== code ? `Renamed ${original.code} to ${code}.` : `Saved ${code}.`) : `Added ${code}.`);
    onClose();
  };

  return (
    <Modal open={open} onClose={() => (saving ? undefined : onClose())} title={original ? `Edit ${original.code}` : "Add a course"}>
      <form onSubmit={(event) => void save(event)} className="flex flex-col gap-4" noValidate>
        <div>
          <Label htmlFor="course-code">Course code</Label>
          <Input
            id="course-code"
            value={draft.code}
            onChange={(event) => setDraft((current) => ({ ...current, code: event.target.value }))}
            placeholder="CY1020"
            autoComplete="off"
            className="uppercase tabular"
            required
          />
          {original && normaliseCode(draft.code) !== original.code ? (
            <p className="mt-2 text-xs text-[var(--muted)]">{`Every paper and Vault file under ${original.code} moves to the new code.`}</p>
          ) : null}
        </div>
        <div>
          <Label htmlFor="course-name">Name</Label>
          <Input
            id="course-name"
            value={draft.name}
            onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
            placeholder="Organic Chemistry I"
            autoComplete="off"
            required
          />
        </div>
        <div>
          <Label htmlFor="course-semester">Semester</Label>
          <Select id="course-semester" value={draft.semester} onChange={(event) => setDraft((current) => ({ ...current, semester: event.target.value }))}>
            <option value="">Not set</option>
            {SEMESTERS.map((value) => (
              <option key={value} value={String(value)}>
                {semesterLabel(value)}
              </option>
            ))}
          </Select>
        </div>
        <FieldError>{error}</FieldError>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            {original ? "Save" : "Add course"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
