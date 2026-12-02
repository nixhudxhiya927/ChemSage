"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { CloudUpload, RefreshCw, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { FieldError, Input, Label, Select, Textarea } from "@/components/ui/Input";
import { CoursePicker } from "./CoursePicker";
import { FileBadge } from "./FileRow";
import { ITEM_COLUMNS } from "./useLibrary";
import { supabase } from "@/lib/supabase";
import { storagePath, uploadWithProgress, type UploadHandle } from "@/lib/upload";
import {
  EXAM_TYPES,
  LIBRARY,
  MAX_FILE_MB,
  NOTE_CATEGORIES,
  SEMESTERS,
  categoryLabel,
  currentSemester,
  fileSizeError,
  fileTypeError,
  paperName,
  storageLocation,
  titleFromFileName,
  type LibraryItem,
  type LibraryKind,
} from "@/lib/library";
import type { Course, ExamPaper, Profile, ResourceItem } from "@/lib/types";
import { cn, formatBytes } from "@/lib/utils";

interface FormState {
  title: string;
  course: string | null;
  semester: number | null;
  faculty: string;
  examType: string;
  year: number;
  category: string;
  description: string;
  tags: string;
}

const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 16 }, (_, index) => THIS_YEAR - index);

function initialState(kind: LibraryKind, profile: Profile, item?: LibraryItem | null): FormState {
  if (item && kind === "paper") {
    const paper = item as ExamPaper;
    return { title: paper.title, course: paper.course_code ?? null, semester: paper.semester ?? null, faculty: paper.faculty ?? "", examType: paper.exam_type, year: paper.year, category: "Notes", description: "", tags: "" };
  }
  if (item) {
    const note = item as ResourceItem;
    return { title: note.title, course: note.course_code ?? null, semester: note.semester ?? null, faculty: note.faculty ?? "", examType: "End Sem", year: THIS_YEAR, category: note.category, description: note.description ?? "", tags: (note.tags ?? []).join(", ") };
  }
  return { title: "", course: null, semester: currentSemester(profile.batch_year), faculty: "", examType: "End Sem", year: THIS_YEAR, category: "Notes", description: "", tags: "" };
}

/**
 * The library view gives this a new `key` for each opening, so the form always starts from
 * the file being edited, or empty.
 *
 * Contribute a past paper or upload notes; with `item`, edit one (details, and optionally
 * replace the file). The file goes to Storage first with a real progress bar, then the row
 * is written; if the row fails the file is removed again, so nothing is left orphaned.
 */
export function ContributeDialog({
  kind,
  open,
  onClose,
  profile,
  courses,
  onCourseAdded,
  item,
  onSaved,
}: {
  kind: LibraryKind;
  open: boolean;
  onClose: () => void;
  profile: Profile;
  courses: Course[];
  onCourseAdded: (course: Course) => void;
  item?: LibraryItem | null;
  onSaved: (item: LibraryItem, created: boolean) => void;
}) {
  const spec = LIBRARY[kind];
  const editing = Boolean(item);
  const ids = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<UploadHandle | null>(null);

  const [form, setForm] = useState<FormState>(() => initialState(kind, profile, item));
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [duplicateResult, setDuplicateResult] = useState<{ key: string; rows: ExamPaper[] }>({ key: "", rows: [] });
  const duplicateKey = kind === "paper" && open && form.course ? `${form.course}|${form.examType}|${form.year}` : "";
  const duplicates = duplicateKey && duplicateResult.key === duplicateKey ? duplicateResult.rows : [];

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }));

  // A paper that may already be in the library: same course, exam and year
  useEffect(() => {
    if (!duplicateKey || !form.course) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      let query = supabase.from("exam_papers").select("id, title, exam_type, year, course_code").eq("course_code", form.course).eq("exam_type", form.examType).eq("year", form.year).limit(3);
      if (item) query = query.neq("id", item.id);
      const { data } = await query;
      if (alive) setDuplicateResult({ key: duplicateKey, rows: (data ?? []) as ExamPaper[] });
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [duplicateKey, form.course, form.examType, form.year, item]);

  const chooseFile = (next: File | null) => {
    if (!next) return;
    const problem = fileTypeError(kind, next) ?? fileSizeError(next);
    setFileError(problem);
    if (problem) return;
    setFile(next);
    if (kind === "note" && !form.title.trim()) update("title", titleFromFileName(next.name).slice(0, 200));
  };

  const pickCourse = (course: Course | null) => {
    setForm((current) => ({
      ...current,
      course: course?.code ?? null,
      semester: course?.semester ?? current.semester,
      title: kind === "paper" && course && (!current.title.trim() || courses.some((c) => c.name === current.title)) ? course.name : current.title,
    }));
  };

  const busy = progress !== null;

  const close = () => {
    if (busy) uploadRef.current?.abort();
    onClose();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!editing && !file) return setFileError(`Choose the ${kind === "paper" ? "paper" : "file"} to upload.`);
    const title = (kind === "paper" && !form.title.trim() ? form.course ?? "" : form.title).trim();
    if (title.length < 2) return setError(kind === "paper" ? "Pick a course, or give the paper a title such as the course name." : "Give the file a title.");
    if (kind === "note" && !form.semester && !form.course) return setError("Choose a semester or a course, so classmates can find it.");

    const tags = form.tags
      .split(",")
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 10);

    const fields: Record<string, unknown> =
      kind === "paper"
        ? { title, course_code: form.course, semester: form.semester, faculty: form.faculty.trim() || null, exam_type: form.examType, year: form.year }
        : { title, course_code: form.course, semester: form.semester, faculty: form.faculty.trim() || null, category: form.category, description: form.description.trim() || null, tags };

    // 1. The file, when there is a new one
    let uploaded: { url: string; path: string } | null = null;
    if (file) {
      setProgress(0);
      const path = `${profile.id}/${storagePath(file.name)}`;
      const handle = uploadWithProgress(spec.bucket, path, file, setProgress);
      uploadRef.current = handle;
      const { error: uploadError } = await handle.done;
      uploadRef.current = null;
      if (uploadError) {
        setProgress(null);
        return setError(uploadError === "Upload cancelled." ? null : `The upload failed: ${uploadError}`);
      }
      const { data } = supabase.storage.from(spec.bucket).getPublicUrl(path);
      uploaded = { url: data.publicUrl, path };
      Object.assign(fields, { file_url: data.publicUrl, file_size: file.size, file_type: file.type || null });
    } else {
      setProgress(100);
    }

    // 2. The row
    const request = editing
      ? supabase.from(spec.table).update(fields).eq("id", item!.id).select(ITEM_COLUMNS).single()
      : supabase.from(spec.table).insert({ ...fields, uploaded_by: profile.id }).select(ITEM_COLUMNS).single();
    const { data: row, error: rowError } = await request;

    if (rowError || !row) {
      if (uploaded) await supabase.storage.from(spec.bucket).remove([uploaded.path]);
      setProgress(null);
      return setError(rowError?.message ?? "The file could not be saved.");
    }

    // 3. A replaced file's old copy goes
    if (editing && uploaded && item) {
      const old = storageLocation(item.file_url);
      if (old) await supabase.storage.from(old.bucket).remove([old.path]);
    }

    setProgress(null);
    const saved = row as unknown as LibraryItem;
    toast.success(editing ? "Changes saved." : kind === "paper" ? "Thank you. The paper is in the library." : "Thank you. Your file is in the Vault.");
    onSaved(saved, !editing);
    onClose();
  };

  const heading = editing ? "Edit details" : kind === "paper" ? "Contribute a past paper" : "Upload to the Vault";

  return (
    <Modal open={open} onClose={close} title={heading} maxWidth="lg" sheet>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {/* File */}
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept={spec.accept}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              chooseFile(event.target.files?.[0] ?? null);
              event.target.value = "";
            }}
          />
          {file || (editing && item) ? (
            <div className="flex items-center gap-3 rounded-[var(--radius-inner)] bg-[var(--surface)] p-3">
              <FileBadge item={file ? { file_type: file.type, file_url: file.name } : item!} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--text)]">{file ? file.name : "Current file"}</p>
                <p className="text-xs text-[var(--muted)]">{file ? formatBytes(file.size) : formatBytes(item?.file_size) || "Stored"}</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()} disabled={busy}>
                <RefreshCw size={15} /> {file ? "Change" : "Replace file"}
              </Button>
              {file && !editing ? (
                <button type="button" aria-label="Remove file" onClick={() => setFile(null)} disabled={busy} className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]">
                  <X size={16} />
                </button>
              ) : null}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                chooseFile(event.dataTransfer.files?.[0] ?? null);
              }}
              className={cn(
                "flex w-full flex-col items-center justify-center gap-2 rounded-[var(--radius-inner)] border-2 border-dashed px-6 py-8 text-center transition-colors duration-[var(--t-hover)]",
                dragging ? "border-[var(--accent)] bg-[var(--pill-accent-bg)]" : "border-[var(--control)] hover:border-[var(--control-strong)] hover:bg-[var(--surface)]",
              )}
            >
              <CloudUpload size={28} strokeWidth={1.6} className={dragging ? "text-[var(--accent)]" : "text-[var(--muted)]"} />
              <span className="text-sm font-medium text-[var(--text)]">Drop the file here, or click to choose</span>
              <span className="text-xs text-[var(--muted)]">
                {spec.acceptLabel}, up to {MAX_FILE_MB} MB
              </span>
            </button>
          )}
          <FieldError>{fileError}</FieldError>
        </div>

        {/* Course and semester */}
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8.5rem]">
          <div>
            <Label htmlFor={`${ids}-course`}>Course</Label>
            <CoursePicker inputId={`${ids}-course`} courses={courses} value={form.course} onChange={pickCourse} onCourseAdded={onCourseAdded} semesterHint={form.semester} />
          </div>
          <div>
            <Label htmlFor={`${ids}-sem`}>Semester</Label>
            <Select id={`${ids}-sem`} value={form.semester ?? ""} onChange={(event) => update("semester", event.target.value ? Number(event.target.value) : null)}>
              <option value="">Not set</option>
              {SEMESTERS.map((value) => (
                <option key={value} value={value}>
                  Semester {value}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {kind === "paper" ? (
          <>
            <fieldset>
              <legend className="mb-2 block text-sm font-medium text-[var(--text)]">Exam</legend>
              <div className="flex flex-wrap gap-2">
                {EXAM_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={form.examType === type}
                    onClick={() => update("examType", type)}
                    className={cn(
                      "pressable h-9 rounded-full px-4 text-sm",
                      form.examType === type ? "bg-[var(--accent)] font-medium text-white" : "text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)] hover:bg-[var(--hover)]",
                    )}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
              <div>
                <Label htmlFor={`${ids}-year`}>Year</Label>
                <Select id={`${ids}-year`} value={form.year} onChange={(event) => update("year", Number(event.target.value))}>
                  {YEARS.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor={`${ids}-faculty`}>Instructor (optional)</Label>
                <Input id={`${ids}-faculty`} value={form.faculty} onChange={(event) => update("faculty", event.target.value)} placeholder="Prof. A. Kumar" maxLength={80} />
              </div>
            </div>
            <div>
              <Label htmlFor={`${ids}-title`}>Title</Label>
              <Input id={`${ids}-title`} value={form.title} onChange={(event) => update("title", event.target.value)} placeholder="Filled in from the course" maxLength={200} />
              <p className="mt-1.5 text-xs text-[var(--muted)]">
                Shown as <span className="text-[var(--text)]">{paperName({ course_code: form.course, title: form.title || form.course || "Course", exam_type: form.examType as ExamPaper["exam_type"], year: form.year })}</span>
              </p>
            </div>
            {duplicates.length ? (
              <div role="status" className="notice">
                {duplicates.length === 1 ? "A paper" : `${duplicates.length} papers`} for {form.course} {form.examType} {form.year} {duplicates.length === 1 ? "is" : "are"} already in the
                library. Upload anyway if yours is a different paper or a clearer copy.
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div>
              <Label htmlFor={`${ids}-title`}>Title</Label>
              <Input id={`${ids}-title`} value={form.title} onChange={(event) => update("title", event.target.value)} placeholder="e.g. Aldol condensation, lecture 7" maxLength={200} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor={`${ids}-cat`}>Type</Label>
                <Select id={`${ids}-cat`} value={form.category} onChange={(event) => update("category", event.target.value)}>
                  {NOTE_CATEGORIES.map((value) => (
                    <option key={value} value={value}>
                      {categoryLabel(value)}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor={`${ids}-faculty`}>Instructor (optional)</Label>
                <Input id={`${ids}-faculty`} value={form.faculty} onChange={(event) => update("faculty", event.target.value)} placeholder="Prof. A. Kumar" maxLength={80} />
              </div>
            </div>
            <div>
              <Label htmlFor={`${ids}-desc`}>Description (optional)</Label>
              <Textarea id={`${ids}-desc`} rows={2} value={form.description} onChange={(event) => update("description", event.target.value)} placeholder="What it covers, which lectures, anything to know" maxLength={600} />
            </div>
            <div>
              <Label htmlFor={`${ids}-tags`}>Tags (optional)</Label>
              <Input id={`${ids}-tags`} value={form.tags} onChange={(event) => update("tags", event.target.value)} placeholder="quiz 1, aldol, handwritten" />
              <p className="mt-1.5 text-xs text-[var(--muted)]">Separate with commas. Up to 10; they help search.</p>
            </div>
          </>
        )}

        {error ? <p role="alert" className="text-sm text-[var(--negative)]">{error}</p> : null}

        {/* Progress and actions */}
        <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center gap-3 border-t border-[var(--rule)] bg-[var(--overlay)] px-5 py-3">
          {progress !== null ? (
            <div className="min-w-0 flex-1" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Upload progress">
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--rule)]">
                <div className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-200" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-1 text-xs text-[var(--muted)] tabular">{progress < 100 ? `Uploading… ${progress}%` : "Saving…"}</p>
            </div>
          ) : (
            <p className="min-w-0 flex-1 text-xs text-[var(--muted)]">Visible to everyone in the department.</p>
          )}
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {editing ? "Save" : "Upload"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
