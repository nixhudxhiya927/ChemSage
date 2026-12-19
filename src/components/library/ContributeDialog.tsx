"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, ChevronDown, CloudUpload, Minimize2, RefreshCw, Send, ShieldCheck, Undo2, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { FieldError, Input, Label, Select, Textarea } from "@/components/ui/Input";
import { CompressStudio } from "./CompressStudio";
import { CoursePicker } from "./CoursePicker";
import { FileBadge } from "./FileRow";
import { LEGACY_ITEM_COLUMNS } from "./useLibrary";
import { useQuota } from "./QuotaMeter";
import { isDemoMode, supabase } from "@/lib/supabase";
import { isCancelledUpload, storagePath, uploadWithProgress, type UploadHandle, type UploadProgress } from "@/lib/upload";
import { canCompress, compressHint, type CompressResult } from "@/lib/compress";
import { makePreview } from "@/lib/preview";
import { refreshQuota } from "@/lib/files";
import {
  EXAM_TYPES,
  LIBRARY,
  MAX_FILE_BYTES,
  NOTE_CATEGORIES,
  SEMESTERS,
  categoryLabel,
  currentSemester,
  fileContentError,
  fileTypeError,
  mimeOf,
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

type Errors = Partial<Record<"file" | "course" | "semester" | "title" | "description" | "rules", string>>;

const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 16 }, (_, index) => THIS_YEAR - index);
const MIN_DESCRIPTION = 10;
const RULES_KEY = "chemsage-upload-rules-read";

/** The few rules that matter, shown before an upload (collapsed once read). */
const RULES: Record<LibraryKind, string[]> = {
  paper: [
    "Question papers from the department's courses only, every page readable.",
    "Nothing personal: no answer scripts, names or roll numbers.",
  ],
  note: [
    "Course material you may share: your notes, lab manuals, slides. No pirated or paid books.",
    "Nothing personal: no phone numbers, ID cards, or others' work without permission.",
  ],
};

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

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, "")} MB`;

/** Past this a file is worth shrinking even when it fits: it is slow to send and to open on a phone. */
const HEAVY_BYTES = 8 * 1024 * 1024;

/** "Uploading 42% at 2.1 MB/s, about 20 s left" */
function transferLine(stage: string, transfer: UploadProgress | null, percent: number) {
  if (percent >= 100) return `${stage}…`;
  if (!transfer?.speed || transfer.secondsLeft === null) return `${stage}… ${percent}%`;
  const left = transfer.secondsLeft < 60 ? `${transfer.secondsLeft} s` : `${Math.ceil(transfer.secondsLeft / 60)} min`;
  return `${stage} ${percent}% at ${formatBytes(transfer.speed)}/s, about ${left} left`;
}

/** Inserts or updates the row; without migration 021's columns it retries without them. */
async function saveRow(kind: LibraryKind, fields: Record<string, unknown>, id: string | null, profileId: string) {
  const table = LIBRARY[kind].table;
  const run = (values: Record<string, unknown>) =>
    id
      ? supabase.from(table).update(values).eq("id", id).select(LEGACY_ITEM_COLUMNS).single()
      : supabase.from(table).insert({ ...values, uploaded_by: profileId }).select(LEGACY_ITEM_COLUMNS).single();
  const first = await run(fields);
  if (first.error && /preview_url|folder_id/.test(first.error.message)) {
    const rest = { ...fields };
    delete rest.preview_url;
    return run(rest);
  }
  return first;
}

/**
 * The library view gives this a new `key` for each opening, so the form always starts from
 * the file being edited, or empty.
 *
 * Contribute a past paper or upload notes; with `item`, edit one (details, and optionally
 * replace the file). The file goes to Storage first with a real progress bar, then the row
 * is written; if the row fails the file is removed again, so nothing is left orphaned.
 * Files over the limit can be compressed here, or sent to an admin for approval.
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
  /** Counts file choices, so a slow check of one file can't overwrite a later choice */
  const choiceRef = useRef(0);
  const quota = useQuota();

  const [form, setForm] = useState<FormState>(() => initialState(kind, profile, item));
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [transfer, setTransfer] = useState<UploadProgress | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(() => {
    try {
      return typeof window === "undefined" || window.localStorage.getItem(RULES_KEY) !== "1";
    } catch {
      return true;
    }
  });
  const [agreed, setAgreed] = useState(editing);
  const [studio, setStudio] = useState(false);
  /** The compressed copy in use, and the original it came from (to undo) */
  const [compressed, setCompressed] = useState<{ result: CompressResult; original: File } | null>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [requestSent, setRequestSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [duplicateResult, setDuplicateResult] = useState<{ key: string; rows: ExamPaper[] }>({ key: "", rows: [] });
  const duplicateKey = kind === "paper" && open && form.course ? `${form.course}|${form.examType}|${form.year}` : "";
  const duplicates = duplicateKey && duplicateResult.key === duplicateKey ? duplicateResult.rows : [];

  const normalLimit = quota?.max_file_bytes ?? MAX_FILE_BYTES;
  const grant = quota?.large_grant ?? null;
  // The most an admin can approve for one file; the same as the normal limit when there is no room above it
  const largeLimit = Math.max(normalLimit, quota?.large_file_bytes ?? normalLimit);
  // An approval is for one file up to the size the admin chose (older databases: the file's size plus a margin)
  const limit = grant ? Math.max(normalLimit, Math.min(largeLimit, grant.approved_bytes ?? grant.file_size * 1.1 + 1024 * 1024)) : normalLimit;
  const overLimit = Boolean(file && file.size > limit);
  const canAsk = Boolean(file && !grant && largeLimit > normalLimit && file.size <= largeLimit);
  const uploadsLeft = quota && !quota.exempt ? Math.max(0, quota.uploads.limit - quota.uploads.used) : null;
  const bytesLeft = quota && !quota.exempt && quota.uploads.bytes_limit ? Math.max(0, quota.uploads.bytes_limit - (quota.uploads.bytes ?? 0)) : null;
  const outOfUploads = !editing && uploadsLeft === 0;

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key === "course" ? "course" : key]: undefined }));
  };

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

  const chooseFile = async (chosen: File | null) => {
    if (!chosen) return;
    const choice = ++choiceRef.current;
    let problem = fileTypeError(kind, chosen);
    // Some systems hand over a file with no type; it is stored under the one its name gives
    const type = mimeOf(chosen);
    const next = type && type !== chosen.type ? new File([chosen], chosen.name, { type, lastModified: chosen.lastModified }) : chosen;
    problem ??= await fileContentError(next);
    if (choice !== choiceRef.current) return;
    setErrors((current) => ({ ...current, file: problem ?? undefined }));
    if (problem) return;
    setStudio(false);
    setCompressed(null);
    setAsking(false);
    setRequestSent(false);
    setFile(next);
    if (kind === "note" && !form.title.trim()) update("title", titleFromFileName(next.name).slice(0, 200));
  };

  /** The compressor hands back the copy the person chose to use */
  const applyCompressed = (result: CompressResult) => {
    if (!file) return;
    setCompressed({ result, original: compressed?.original ?? file });
    setFile(result.file);
    setStudio(false);
    setErrors((current) => ({ ...current, file: undefined }));
    setAsking(false);
  };

  const undoCompression = () => {
    if (!compressed) return;
    setFile(compressed.original);
    setCompressed(null);
  };

  const sendRequest = async () => {
    if (!file) return;
    if (reason.trim().length < 10) return setError("Say in a sentence why this file needs to be bigger (at least 10 characters).");
    if (file.size > largeLimit) return setError(`Even with approval the limit is ${mb(largeLimit)}. Compress it or split it into parts.`);
    setSending(true);
    setError(null);
    if (isDemoMode) {
      await new Promise((resolve) => setTimeout(resolve, 400));
    } else {
      const { error: requestError } = await supabase.from("upload_requests").insert({ kind, file_name: file.name.slice(0, 200), file_size: file.size, reason: reason.trim().slice(0, 500) });
      if (requestError) {
        setSending(false);
        return setError(/upload_requests/.test(requestError.message) ? "Requests arrive with the next database update." : requestError.message);
      }
    }
    setSending(false);
    setRequestSent(true);
    void refreshQuota();
    toast.success("Request sent to the admins.", { description: "You'll get a notification when they answer. Keep the file; once approved, upload it here within 7 days." });
  };

  const pickCourse = (course: Course | null) => {
    setForm((current) => ({
      ...current,
      course: course?.code ?? null,
      semester: course?.semester ?? current.semester,
      title: kind === "paper" && course && (!current.title.trim() || courses.some((c) => c.name === current.title)) ? course.name : current.title,
    }));
    setErrors((current) => ({ ...current, course: undefined, semester: undefined }));
  };

  const busy = progress !== null;

  // Closing the tab mid-upload would lose it: the browser asks first
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const close = () => {
    if (busy) uploadRef.current?.abort();
    onClose();
  };

  const validate = (): Errors => {
    const found: Errors = {};
    if (!editing && !file) found.file = `Choose the ${kind === "paper" ? "paper" : "file"} to upload.`;
    if (file && file.size > limit) found.file = `This file is ${mb(file.size)}; the limit is ${mb(limit)}.`;
    if (!form.course) found.course = "Choose the course. If it's missing, add it from the list.";
    if (!form.semester) found.semester = "Choose the semester.";
    const title = (kind === "paper" && !form.title.trim() ? (form.course ?? "") : form.title).trim();
    if (title.length < 2) found.title = kind === "paper" ? "Give the paper a title, such as the course name." : "Give the file a title.";
    if (kind === "note" && form.description.trim().length < MIN_DESCRIPTION) found.description = `Say what it covers in a few words (at least ${MIN_DESCRIPTION} characters).`;
    if (!editing && !agreed) found.rules = "Confirm that the upload follows the rules.";
    return found;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) {
      if (found.rules) setRulesOpen(true);
      return;
    }
    if (outOfUploads) return setError("You have used today's uploads. They free up over the next 24 hours.");
    if (file && bytesLeft !== null && file.size > bytesLeft) return setError(`This file would pass today's upload allowance (${mb(bytesLeft)} left). Compress it or try again tomorrow.`);

    try {
      window.localStorage.setItem(RULES_KEY, "1");
    } catch {
      // Not remembered: the rules open again next time.
    }

    const title = (kind === "paper" && !form.title.trim() ? (form.course ?? "") : form.title).trim();
    const tags = form.tags
      .split(",")
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 10);

    const fields: Record<string, unknown> =
      kind === "paper"
        ? { title, course_code: form.course, semester: form.semester, faculty: form.faculty.trim() || null, exam_type: form.examType, year: form.year }
        : { title, course_code: form.course, semester: form.semester, faculty: form.faculty.trim() || null, category: form.category, description: form.description.trim() || null, tags };

    // 1. The file, when there is a new one, and its small preview
    let uploaded: { bucket: string; path: string } | null = null;
    let previewPath: { bucket: string; path: string } | null = null;
    if (file) {
      setProgress(0);
      setTransfer(null);
      setStage("Uploading");
      const bucket = file.size > normalLimit ? "large_files" : spec.bucket;
      const path = `${profile.id}/${storagePath(file.name)}`;
      const handle = uploadWithProgress(bucket, path, file, (next) => {
        setProgress(next.percent);
        setTransfer(next);
      });
      uploadRef.current = handle;
      const { error: uploadError } = await handle.done;
      uploadRef.current = null;
      setTransfer(null);
      if (uploadError) {
        setProgress(null);
        setStage(null);
        const friendly = /row-level security|policy/i.test(uploadError)
          ? bucket === "large_files"
            ? "This larger upload needs an admin's approval first."
            : "Storage refused the upload: today's upload allowance may be used up."
          : uploadError;
        return setError(isCancelledUpload(uploadError) ? null : `The upload failed: ${friendly}`);
      }
      const { data } = supabase.storage.from(bucket).getPublicUrl(path);
      uploaded = { bucket, path };
      Object.assign(fields, { file_url: data.publicUrl, file_size: file.size, file_type: file.type || null });

      if (!isDemoMode) {
        setStage("Making a preview");
        const preview = await makePreview(file);
        if (preview) {
          const target = `${profile.id}/previews/${storagePath(file.name).replace(/\.[^.]+$/, "")}.${preview.type === "image/webp" ? "webp" : "jpg"}`;
          const { error: previewError } = await supabase.storage.from(bucket).upload(target, preview, { contentType: preview.type, upsert: false });
          if (!previewError) {
            previewPath = { bucket, path: target };
            fields.preview_url = supabase.storage.from(bucket).getPublicUrl(target).data.publicUrl;
          }
        }
      }
    } else {
      setProgress(100);
    }

    // 2. The row
    setStage("Saving");
    const { data: row, error: rowError } = await saveRow(kind, fields, editing ? item!.id : null, profile.id);

    if (rowError || !row) {
      if (uploaded) await supabase.storage.from(uploaded.bucket).remove([uploaded.path]);
      if (previewPath) await supabase.storage.from(previewPath.bucket).remove([previewPath.path]);
      setProgress(null);
      setStage(null);
      return setError(rowError?.message ?? "The file could not be saved.");
    }

    // 3. A replaced file's old copy (and its preview) goes
    if (editing && uploaded && item) {
      for (const url of [item.file_url, item.preview_url]) {
        const old = url ? storageLocation(url) : null;
        if (old) await supabase.storage.from(old.bucket).remove([old.path]);
      }
    }

    setProgress(null);
    setStage(null);
    void refreshQuota();
    const saved = row as unknown as LibraryItem;
    toast.success(editing ? "Changes saved." : kind === "paper" ? "Thank you. The paper is in the library." : "Thank you. Your file is in the Vault.");
    onSaved(saved, !editing);
    onClose();
  };

  const heading = editing ? "Edit details" : kind === "paper" ? "Contribute a past paper" : "Upload to the Vault";
  const descriptionLength = form.description.trim().length;

  return (
    <Modal open={open} onClose={close} title={heading} maxWidth="lg" sheet>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {/* Rules */}
        {!editing ? (
          <section className={cn("rounded-[var(--radius-inner)] px-4 py-3", errors.rules ? "bg-[var(--pill-negative-bg)]" : "bg-[var(--surface)]")} aria-labelledby={`${ids}-rules`}>
            <button
              type="button"
              onClick={() => setRulesOpen((value) => !value)}
              aria-expanded={rulesOpen}
              aria-controls={`${ids}-rules-list`}
              className="flex w-full items-center gap-2 text-left"
            >
              <ShieldCheck size={17} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <span id={`${ids}-rules`} className="flex-1 text-sm font-medium text-[var(--text)]">
                Before you upload
              </span>
              <ChevronDown size={16} className={cn("text-[var(--muted)] transition-transform duration-[var(--t-ui)]", rulesOpen && "rotate-180")} aria-hidden="true" />
            </button>
            {rulesOpen ? (
              <ol id={`${ids}-rules-list`} className="mt-2 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-[var(--muted)]">
                {RULES[kind].map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
                <li>Uploads carry your name; files that break these rules are removed.</li>
              </ol>
            ) : null}
            <label className="mt-2.5 flex cursor-pointer items-start gap-2.5 text-sm text-[var(--text)]">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(event) => {
                  setAgreed(event.target.checked);
                  setErrors((current) => ({ ...current, rules: undefined }));
                }}
                className="shrink-0"
                aria-describedby={errors.rules ? `${ids}-rules-error` : undefined}
              />
              <span>This upload follows the rules, and I&apos;m allowed to share it.</span>
            </label>
            <FieldError id={`${ids}-rules-error`}>{errors.rules}</FieldError>
          </section>
        ) : null}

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
              void chooseFile(event.target.files?.[0] ?? null);
              event.target.value = "";
            }}
          />
          {file || (editing && item) ? (
            <div className="flex items-center gap-3 rounded-[var(--radius-inner)] bg-[var(--surface)] p-3">
              <FileBadge item={file ? { file_type: file.type, file_url: file.name } : item!} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--text)]">{file ? file.name : "Current file"}</p>
                <p className={cn("text-xs", overLimit ? "font-medium text-[var(--negative)]" : "text-[var(--muted)]")}>
                  {file ? formatBytes(file.size) : formatBytes(item?.file_size) || "Stored"}
                  {overLimit ? ` · over the ${mb(limit)} limit` : ""}
                  {compressed && file ? ` · compressed from ${formatBytes(compressed.original.size)}` : ""}
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()} disabled={busy}>
                <RefreshCw size={15} /> {file ? "Change" : "Replace file"}
              </Button>
              {file && !editing ? (
                <button
                  type="button"
                  aria-label="Remove file"
                  onClick={() => {
                    setFile(null);
                    setCompressed(null);
                  }}
                  disabled={busy}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]"
                >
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
                void chooseFile(event.dataTransfer.files?.[0] ?? null);
              }}
              className={cn(
                "flex w-full flex-col items-center justify-center gap-2 rounded-[var(--radius-inner)] border-2 border-dashed px-6 py-7 text-center transition-colors duration-[var(--t-hover)]",
                errors.file ? "border-[var(--negative)]" : dragging ? "border-[var(--accent)] bg-[var(--pill-accent-bg)]" : "border-[var(--control)] hover:border-[var(--control-strong)] hover:bg-[var(--surface)]",
              )}
            >
              <CloudUpload size={28} strokeWidth={1.6} className={dragging ? "text-[var(--accent)]" : "text-[var(--muted)]"} />
              <span className="text-sm font-medium text-[var(--text)]">Drop the file here, or click to choose</span>
              <span className="text-xs text-[var(--muted)]">
                {spec.acceptLabel}, up to {mb(limit)}
              </span>
            </button>
          )}
          <FieldError>{errors.file && !overLimit ? errors.file : null}</FieldError>

          {grant ? (
            <p className="mt-2 flex items-start gap-2 text-xs text-[var(--positive)]">
              <CheckCircle2 size={14} className="mt-px shrink-0" aria-hidden="true" />
              An admin approved one larger upload (up to {mb(limit)}, until {new Date(grant.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}).
            </p>
          ) : null}

          {/* Compressed: what changed, with a way back */}
          {compressed && file ? (
            <div className={cn("mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs", overLimit ? "text-[var(--negative)]" : "text-[var(--muted)]")}>
              <span>
                {compressed.result.method}: {formatBytes(compressed.original.size)} → {formatBytes(compressed.result.after)}.
                {overLimit ? ` Still over the limit: ${canAsk ? "try a stronger level, or ask an admin below." : "try a stronger level, or split it into parts."}` : ""}
              </span>
              <button type="button" onClick={() => setStudio(true)} className="font-medium text-[var(--accent-ink)] hover:underline" disabled={busy}>
                Compare
              </button>
              <button type="button" onClick={undoCompression} className="inline-flex items-center gap-1 font-medium text-[var(--accent-ink)] hover:underline" disabled={busy}>
                <Undo2 size={12} aria-hidden="true" /> Use the original
              </button>
            </div>
          ) : null}

          {/* Over the limit: compress, ask, or choose another */}
          {file && overLimit ? (
            <div className="mt-3 rounded-[var(--radius-inner)] border border-[var(--notice-border)] bg-[var(--notice-bg)] p-4 text-sm text-[var(--notice-ink)]">
              <p className="font-medium">
                This file is {mb(file.size)}. The limit is {mb(limit)}.
              </p>
              <p className="mt-1 text-[13px]">
                {canCompress(file)
                  ? `Compress it here: it runs on your device, and you can compare it with the original before using it.${canAsk ? " Or ask an admin to allow this one." : ""}`
                  : (compressHint(file) ?? "This kind of file can't be compressed here.")}
              </p>
              {requestSent ? (
                <p className="mt-3 flex items-center gap-2 text-[13px] font-medium">
                  <CheckCircle2 size={15} aria-hidden="true" /> Request sent. You&apos;ll get a notification when an admin answers.
                </p>
              ) : asking ? (
                <div className="mt-3 space-y-2">
                  <Label htmlFor={`${ids}-reason`} className="text-[var(--notice-ink)]">
                    Why does it need to be this size?
                  </Label>
                  <Textarea
                    id={`${ids}-reason`}
                    rows={2}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    maxLength={500}
                    placeholder="e.g. A full lab manual with colour photos; compressed it's unreadable."
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => void sendRequest()} loading={sending}>
                      <Send size={14} /> Send to admins
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
                      Back
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  {canCompress(file) ? (
                    <Button size="sm" onClick={() => setStudio(true)}>
                      <Minimize2 size={14} /> Compress it
                    </Button>
                  ) : null}
                  {canAsk ? (
                    <Button size="sm" variant="secondary" onClick={() => setAsking(true)}>
                      Ask an admin to allow it
                    </Button>
                  ) : null}
                  <Button size="sm" variant="ghost" onClick={() => fileInputRef.current?.click()}>
                    Choose another file
                  </Button>
                </div>
              )}
              {file.size > largeLimit ? (
                <p className="mt-2 text-xs">
                  {largeLimit > normalLimit ? `Over ${mb(largeLimit)} can't be stored even with approval; split it into parts.` : `Nothing over ${mb(largeLimit)} can be stored. If compressing isn't enough, split it into parts.`}
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Under the limit but heavy: smaller is quicker to send, and to open on a phone */}
          {file && !overLimit && !compressed && file.size > HEAVY_BYTES && canCompress(file) ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-inner)] bg-[var(--surface)] px-3 py-2.5">
              <p className="min-w-0 flex-1 basis-56 text-[13px] leading-snug text-[var(--muted)]">
                This is a large file. Smaller uploads faster and opens quicker on a phone; you compare it with the original before using it.
              </p>
              <Button size="sm" variant="secondary" onClick={() => setStudio(true)} disabled={busy}>
                <Minimize2 size={14} /> Make it smaller
              </Button>
            </div>
          ) : null}
        </div>

        {/* Course and semester */}
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8.5rem]">
          <div>
            <Label htmlFor={`${ids}-course`}>Course</Label>
            <CoursePicker inputId={`${ids}-course`} courses={courses} value={form.course} onChange={pickCourse} onCourseAdded={onCourseAdded} semesterHint={form.semester} />
            <FieldError>{errors.course}</FieldError>
          </div>
          <div>
            <Label htmlFor={`${ids}-sem`}>Semester</Label>
            <Select id={`${ids}-sem`} value={form.semester ?? ""} error={Boolean(errors.semester)} onChange={(event) => update("semester", event.target.value ? Number(event.target.value) : null)}>
              <option value="">Choose</option>
              {SEMESTERS.map((value) => (
                <option key={value} value={value}>
                  Semester {value}
                </option>
              ))}
            </Select>
            <FieldError>{errors.semester}</FieldError>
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
                      "pressable h-9 rounded-[var(--radius-control)] px-4 text-sm",
                      form.examType === type ? "bg-[var(--primary)] font-medium text-[var(--primary-ink)]" : "text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)] hover:bg-[var(--hover)]",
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
              <Input id={`${ids}-title`} value={form.title} error={Boolean(errors.title)} onChange={(event) => update("title", event.target.value)} placeholder="Filled in from the course" maxLength={200} />
              <FieldError>{errors.title}</FieldError>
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
              <Input id={`${ids}-title`} value={form.title} error={Boolean(errors.title)} onChange={(event) => update("title", event.target.value)} placeholder="e.g. Aldol condensation, lecture 7" maxLength={200} />
              <FieldError>{errors.title}</FieldError>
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
              <Label htmlFor={`${ids}-desc`}>What it covers</Label>
              <Textarea
                id={`${ids}-desc`}
                rows={2}
                value={form.description}
                onChange={(event) => update("description", event.target.value)}
                placeholder="Which lectures or topics, handwritten or typed, anything to know"
                maxLength={600}
                aria-invalid={Boolean(errors.description) || undefined}
              />
              {errors.description ? (
                <FieldError>{errors.description}</FieldError>
              ) : (
                <p className="mt-1.5 text-xs text-[var(--muted)] tabular">
                  {descriptionLength < MIN_DESCRIPTION ? `At least ${MIN_DESCRIPTION} characters (${descriptionLength} so far).` : `${descriptionLength} of 600`}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor={`${ids}-tags`}>Tags (optional)</Label>
              <Input id={`${ids}-tags`} value={form.tags} onChange={(event) => update("tags", event.target.value)} placeholder="quiz 1, aldol, handwritten" />
              <p className="mt-1.5 text-xs text-[var(--muted)]">Separate with commas. Up to 10; they help search.</p>
            </div>
          </>
        )}

        {error ? (
          <p role="alert" className="text-sm text-[var(--negative)]">
            {error}
          </p>
        ) : null}

        {/* Progress and actions */}
        <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center gap-3 border-t border-[var(--rule)] bg-[var(--overlay)] px-5 py-3">
          {progress !== null ? (
            <div className="min-w-0 flex-1" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Upload progress">
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--rule)]">
                <div className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-200" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-1 truncate text-xs text-[var(--muted)] tabular">{transferLine(stage ?? (progress < 100 ? "Uploading" : "Saving"), transfer, progress)}</p>
            </div>
          ) : (
            <p className={cn("min-w-0 flex-1 text-xs", outOfUploads ? "text-[var(--negative)]" : "text-[var(--muted)]")}>
              {editing
                ? "Visible to everyone in the department."
                : uploadsLeft !== null
                  ? `${uploadsLeft} ${uploadsLeft === 1 ? "upload" : "uploads"}${bytesLeft !== null ? ` and ${mb(bytesLeft)}` : ""} left today.`
                  : "Visible to everyone in the department."}
            </p>
          )}
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={outOfUploads || overLimit}>
            {editing ? "Save" : "Upload"}
          </Button>
        </div>
      </form>
      {studio && (compressed?.original ?? file) ? (
        <CompressStudio file={compressed?.original ?? file!} limit={limit} onUse={applyCompressed} onClose={() => setStudio(false)} />
      ) : null}
    </Modal>
  );
}
