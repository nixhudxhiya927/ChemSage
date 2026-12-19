"use client";

import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { FolderInput } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Label, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { CoursePicker } from "./CoursePicker";
import { rowTitle } from "./FileRow";
import { supabase } from "@/lib/supabase";
import { SEMESTERS, type LibraryItem, type LibraryKind } from "@/lib/library";
import type { Course, LibraryFolder } from "@/lib/types";

/**
 * File something under the right course, folder and semester. Any member may do this; the
 * move is logged with their name and shown on the file ("Moved by …").
 */
export function MoveDialog({
  kind,
  item,
  courses,
  onCourseAdded,
  onClose,
  onMoved,
}: {
  kind: LibraryKind;
  item: LibraryItem;
  courses: Course[];
  onCourseAdded: (course: Course) => void;
  onClose: () => void;
  onMoved: (patch: Partial<LibraryItem>) => void;
}) {
  const ids = useId();
  const [course, setCourse] = useState<string | null>(item.course_code ?? null);
  const [folder, setFolder] = useState<string | null>(item.folder_id ?? null);
  const [semester, setSemester] = useState<number | null>(item.semester ?? null);
  const [folders, setFolders] = useState<{ course: string | null; rows: LibraryFolder[] }>({ course: null, rows: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = folders.course === course ? folders.rows : [];

  useEffect(() => {
    if (!course) return;
    let alive = true;
    void supabase
      .from("library_folders")
      .select("id, kind, course_code, name")
      .eq("kind", kind)
      .eq("course_code", course)
      .order("name")
      .then(({ data }) => alive && setFolders({ course, rows: (data ?? []) as LibraryFolder[] }));
    return () => {
      alive = false;
    };
  }, [kind, course]);

  const unchanged = course === (item.course_code ?? null) && folder === (item.folder_id ?? null) && semester === (item.semester ?? null);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!course) return setError("Choose the course this belongs to.");
    setSaving(true);
    setError(null);
    const { data, error: moveError } = await supabase.rpc("move_library_item", {
      p_kind: kind,
      p_id: item.id,
      p_course: course,
      p_folder: folder,
      p_semester: semester,
    });
    setSaving(false);
    if (moveError) return setError(/move_library_item/.test(moveError.message) ? "Moving files arrives with the next database update." : moveError.message);
    const moved = (data ?? {}) as Partial<LibraryItem>;
    const folderName = list.find((candidate) => candidate.id === folder)?.name;
    toast.success(`Moved to ${course}${folderName ? ` › ${folderName}` : ""}.`);
    onMoved({ course_code: course, folder_id: folder, semester: moved.semester ?? semester, moved_by: moved.moved_by, moved_at: moved.moved_at });
    onClose();
  };

  return (
    <Modal open onClose={onClose} title="Move" titleIcon={<FolderInput size={18} className="text-[var(--muted)]" />} maxWidth="md" sheet>
      <form onSubmit={save} className="space-y-4" noValidate>
        <p className="truncate text-sm text-[var(--muted)]">{rowTitle(kind, item)}</p>
        <div>
          <Label htmlFor={`${ids}-course`}>Course</Label>
          <CoursePicker
            inputId={`${ids}-course`}
            courses={courses}
            value={course}
            semesterHint={semester}
            onCourseAdded={onCourseAdded}
            onChange={(next) => {
              setCourse(next?.code ?? null);
              setFolder(null);
              if (next?.semester) setSemester(next.semester);
            }}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <div>
            <Label htmlFor={`${ids}-folder`}>Folder</Label>
            <Select id={`${ids}-folder`} value={folder ?? ""} disabled={!course} onChange={(event) => setFolder(event.target.value || null)}>
              <option value="">{course ? `${course}, no folder` : "Choose a course first"}</option>
              {list.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor={`${ids}-sem`}>Semester</Label>
            <Select id={`${ids}-sem`} value={semester ?? ""} onChange={(event) => setSemester(event.target.value ? Number(event.target.value) : null)}>
              <option value="">Not set</option>
              {SEMESTERS.map((value) => (
                <option key={value} value={value}>
                  Semester {value}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <p className="text-xs text-[var(--muted)]">Anyone in the department can file things. Your name is shown on the file as the last person who moved it.</p>
        {error ? (
          <p role="alert" className="text-sm text-[var(--negative)]">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={unchanged}>
            Move here
          </Button>
        </div>
      </form>
    </Modal>
  );
}
