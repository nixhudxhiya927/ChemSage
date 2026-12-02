"use client";

/**
 * Past Papers dialogs: Contribute a paper, Paper preview, Edit details and Replace file.
 * Each is the shared Modal (focus trap, Esc and scrim close, focus returns to the trigger,
 * a bottom sheet on phones).
 */

import { useId, useRef, useState } from "react";
import { Download, FileText, Flag, Link2, Pencil, RefreshCw, RotateCcw, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/Feedback";
import { FieldError, Input, Label, Select } from "@/components/ui/Input";
import { Missing, ProgressBar, Segmented } from "@/components/ui/Kit";
import { Modal } from "@/components/ui/Modal";
import { supabase } from "@/lib/supabase";
import { cn, formatBytes, shortDate, timeAgo } from "@/lib/utils";
import {
  EXAM_TYPES,
  FILE_ACCEPT,
  MAX_FILE_MB,
  fileSizeError,
  nextVersion,
  paperShortName,
  paperTitle,
  semesterLabel,
  versionLabel,
  type ExamType,
  type PaperRow,
} from "./lib";

const BUCKET = "past_papers";

/** Where an upload lands in the bucket: a timestamp keeps two files with one name apart. */
function storagePath(file: File) {
  return `${Date.now()}-${file.name}`;
}

/* ═══ Shared fields ═════════════════════════════════════════════════════════ */

interface PaperValues {
  courseCode: string;
  subject: string;
  examType: ExamType;
  year: string;
  semester: string;
  faculty: string;
}

const THIS_YEAR = new Date().getFullYear();
/** Every year back to 2000, as the old upload form allowed. */
const YEARS = Array.from({ length: Math.max(1, THIS_YEAR - 1999) }, (_, index) => String(THIS_YEAR - index));
const SEMESTERS = ["1", "2", "3", "4", "5", "6", "7", "8"];

function withValue(options: string[], value: string) {
  return value && !options.includes(value) ? [value, ...options] : options;
}

function PaperFields({
  values,
  onChange,
  subjectError,
  disabled,
}: {
  values: PaperValues;
  onChange: (next: PaperValues) => void;
  subjectError?: string | null;
  disabled?: boolean;
}) {
  const id = useId();
  const set = <K extends keyof PaperValues>(key: K, value: PaperValues[K]) => onChange({ ...values, [key]: value });
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${id}-code`}>Course code</Label>
          <Input
            id={`${id}-code`}
            value={values.courseCode}
            onChange={(event) => set("courseCode", event.target.value.toUpperCase())}
            placeholder="CY1020"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div>
          <Label htmlFor={`${id}-subject`}>Subject</Label>
          <Input
            id={`${id}-subject`}
            value={values.subject}
            onChange={(event) => set("subject", event.target.value)}
            placeholder="Organic Chemistry"
            error={Boolean(subjectError)}
            aria-describedby={subjectError ? `${id}-subject-error` : undefined}
            required
          />
          <FieldError id={`${id}-subject-error`}>{subjectError}</FieldError>
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium text-[var(--text)]">
          Exam type
        </p>
        <Segmented
          label="Exam type"
          value={values.examType}
          onChange={(value) => set("examType", value)}
          options={EXAM_TYPES.map((type) => ({ value: type, label: type }))}
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor={`${id}-year`}>Year</Label>
          <Select id={`${id}-year`} value={values.year} onChange={(event) => set("year", event.target.value)}>
            {withValue(YEARS, values.year).map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor={`${id}-semester`}>Semester</Label>
          <Select id={`${id}-semester`} value={values.semester} onChange={(event) => set("semester", event.target.value)}>
            {withValue(SEMESTERS, values.semester).map((semester) => (
              <option key={semester} value={semester}>
                {semesterLabel(semester)}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <div>
        <Label htmlFor={`${id}-faculty`}>Faculty</Label>
        <Input id={`${id}-faculty`} value={values.faculty} onChange={(event) => set("faculty", event.target.value)} placeholder="Instructor A" />
      </div>
    </fieldset>
  );
}

/* ═══ File picker: drop or choose, 50 MB at most ════════════════════════════ */

function FilePicker({
  file,
  onPick,
  error,
  disabled,
  label,
}: {
  file: File | null;
  onPick: (file: File) => void;
  error?: string | null;
  disabled?: boolean;
  label: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const id = useId();
  const choose = () => inputRef.current?.click();
  return (
    <div>
      <p id={`${id}-label`} className="mb-2 text-sm font-medium text-[var(--text)]">
        {label}
      </p>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const dropped = event.dataTransfer.files[0];
          if (dropped && !disabled) onPick(dropped);
        }}
        className={cn(
          "flex min-h-16 flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius-inner)] border border-dashed px-4 py-2 transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)]",
          error ? "border-[var(--negative)]" : over ? "border-[var(--control-strong)] bg-[var(--hover)]" : "border-[var(--control)]",
        )}
      >
        {file ? (
          <>
            <FileText size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
            <span className="min-w-0 flex-1 truncate text-sm text-[var(--text)]">{file.name}</span>
            <span className="tabular text-xs text-[var(--muted)]">{formatBytes(file.size)}</span>
            <Button variant="text" onClick={choose} disabled={disabled} aria-describedby={`${id}-label`}>
              Change
            </Button>
          </>
        ) : (
          <>
            <span className="min-w-0 flex-1 text-sm text-[var(--muted)]">Drop the file here, or</span>
            <Button variant="secondary" size="sm" onClick={choose} disabled={disabled} aria-describedby={`${id}-label`}>
              Choose file
            </Button>
          </>
        )}
        <input
          ref={inputRef}
          type="file"
          accept={FILE_ACCEPT}
          className="hidden"
          tabIndex={-1}
          onChange={(event) => {
            const picked = event.target.files?.[0];
            if (picked) onPick(picked);
            event.target.value = "";
          }}
        />
      </div>
      {error ? <FieldError>{error}</FieldError> : <p className="mt-2 text-xs text-[var(--muted)]">PDF, an image or a Word file, up to {MAX_FILE_MB} MB.</p>}
    </div>
  );
}

/* ═══ Contribute a paper ════════════════════════════════════════════════════ */

const STAGES = ["Uploading the file", "Saving the details", "Done"];

export function ContributeDialog({
  open,
  onClose,
  uploaderId,
  onContributed,
}: {
  open: boolean;
  onClose: () => void;
  uploaderId: string;
  onContributed: (paper: { id: string | null; name: string }) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Contribute a paper" maxWidth="lg" sheet>
      {/* Mounted only while open, so every visit starts with an empty form. */}
      {open ? <ContributeForm onClose={onClose} uploaderId={uploaderId} onContributed={onContributed} /> : null}
    </Modal>
  );
}

function ContributeForm({
  onClose,
  uploaderId,
  onContributed,
}: {
  onClose: () => void;
  uploaderId: string;
  onContributed: (paper: { id: string | null; name: string }) => void;
}) {
  const [values, setValues] = useState<PaperValues>({
    courseCode: "",
    subject: "",
    examType: "End Sem",
    year: String(THIS_YEAR),
    semester: "1",
    faculty: "",
  });
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [subjectError, setSubjectError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [stage, setStage] = useState<number | null>(null);
  const busy = stage !== null;

  const pick = (picked: File) => {
    const tooBig = fileSizeError(picked);
    if (tooBig) {
      setFile(null);
      setFileError(tooBig);
      return;
    }
    setFileError(null);
    setFile(picked);
    if (!values.subject.trim()) setValues((current) => ({ ...current, subject: picked.name.replace(/\.[^.]+$/, "") }));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const missingSubject = !values.subject.trim();
    setSubjectError(missingSubject ? "Add the subject." : null);
    if (!file) setFileError((current) => current ?? "Choose the paper's file.");
    if (missingSubject || !file) return;

    setFormError(null);
    setStage(0);
    const path = storagePath(file);
    const upload = await supabase.storage.from(BUCKET).upload(path, file);
    if (upload.error) {
      setFormError(`Couldn't upload the file. ${upload.error.message}`);
      setStage(null);
      return;
    }
    setStage(1);
    const { data: publicUrl } = supabase.storage.from(BUCKET).getPublicUrl(path);
    const row = {
      subject: values.subject.trim(),
      exam_type: values.examType,
      year: Number(values.year),
      semester: values.semester,
      file_url: publicUrl.publicUrl,
      file_size: file.size,
      uploaded_by: uploaderId,
      download_count: 0,
      course_code: values.courseCode.trim() || null,
      faculty: values.faculty.trim() || null,
      version: "v1.0",
      status: "active",
    };
    const { data, error } = await supabase.from("exam_papers").insert(row).select("id").single();
    if (error) {
      setFormError(`Couldn't save the paper. ${error.message}`);
      setStage(null);
      return;
    }
    setStage(2);
    const created = data as { id?: string } | null;
    onContributed({
      id: created?.id ?? null,
      name: paperShortName(row),
    });
    onClose();
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <PaperFields values={values} onChange={setValues} subjectError={subjectError} disabled={busy} />
      <FilePicker label="File" file={file} onPick={pick} error={fileError} disabled={busy} />
      {busy ? (
        <ProgressBar
          label="Contribution progress"
          value={stage ?? 0}
          max={2}
          startLabel={STAGES[stage ?? 0]}
          endLabel={`${Math.round(((stage ?? 0) / 2) * 100)}%`}
        />
      ) : null}
      <InlineAlert tone="error" message={formError} />
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" loading={busy}>
          Contribute paper
        </Button>
      </div>
    </form>
  );
}

/* ═══ Edit details ══════════════════════════════════════════════════════════ */

export function EditPaperDialog({ paper, onClose, onSaved }: { paper: PaperRow | null; onClose: () => void; onSaved: (name: string) => void }) {
  return (
    <Modal open={Boolean(paper)} onClose={onClose} title="Edit details" maxWidth="lg" sheet>
      {paper ? <EditForm key={paper.id} paper={paper} onClose={onClose} onSaved={onSaved} /> : null}
    </Modal>
  );
}

function EditForm({ paper, onClose, onSaved }: { paper: PaperRow; onClose: () => void; onSaved: (name: string) => void }) {
  const [values, setValues] = useState<PaperValues>({
    courseCode: paper.course_code ?? "",
    subject: paper.subject,
    examType: (EXAM_TYPES as readonly string[]).includes(paper.exam_type) ? paper.exam_type : "End Sem",
    year: String(paper.year),
    semester: String(paper.semester ?? "") || "1",
    faculty: paper.faculty ?? "",
  });
  const [subjectError, setSubjectError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!values.subject.trim()) {
      setSubjectError("Add the subject.");
      return;
    }
    setSubjectError(null);
    setSaving(true);
    const update = {
      subject: values.subject.trim(),
      course_code: values.courseCode.trim() || null,
      faculty: values.faculty.trim() || null,
      exam_type: values.examType,
      year: Number(values.year),
      semester: values.semester,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from("exam_papers").update(update).eq("id", paper.id);
    setSaving(false);
    if (error) {
      setFormError(`Couldn't save the changes. ${error.message}`);
      return;
    }
    onSaved(paperShortName(update));
    onClose();
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <PaperFields values={values} onChange={setValues} subjectError={subjectError} disabled={saving} />
      <InlineAlert tone="error" message={formError} />
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" loading={saving}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

/* ═══ Replace file ══════════════════════════════════════════════════════════ */

export function ReplaceFileDialog({ paper, onClose, onReplaced }: { paper: PaperRow | null; onClose: () => void; onReplaced: (message: string) => void }) {
  return (
    <Modal open={Boolean(paper)} onClose={onClose} title="Replace file" maxWidth="md" sheet>
      {paper ? <ReplaceForm key={paper.id} paper={paper} onClose={onClose} onReplaced={onReplaced} /> : null}
    </Modal>
  );
}

function ReplaceForm({ paper, onClose, onReplaced }: { paper: PaperRow; onClose: () => void; onReplaced: (message: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const version = nextVersion(paper.version);

  const pick = (picked: File) => {
    const tooBig = fileSizeError(picked);
    setFileError(tooBig);
    setFile(tooBig ? null : picked);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file) {
      setFileError((current) => current ?? "Choose the new file.");
      return;
    }
    setBusy(true);
    setFormError(null);
    const path = storagePath(file);
    const upload = await supabase.storage.from(BUCKET).upload(path, file);
    if (upload.error) {
      setFormError(`Couldn't upload the file. ${upload.error.message}`);
      setBusy(false);
      return;
    }
    const { data: publicUrl } = supabase.storage.from(BUCKET).getPublicUrl(path);
    const { error } = await supabase
      .from("exam_papers")
      .update({ file_url: publicUrl.publicUrl, file_size: file.size, version, updated_at: new Date().toISOString() })
      .eq("id", paper.id);
    setBusy(false);
    if (error) {
      setFormError(`Couldn't save the new file. ${error.message}`);
      return;
    }
    onReplaced(`Replaced the file. ${paperShortName(paper)} is now version ${versionLabel(version)}.`);
    onClose();
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <p className="text-body">
        {paperTitle(paper)} moves from version {versionLabel(paper.version)} to {versionLabel(version)}.
      </p>
      <FilePicker label="New file" file={file} onPick={pick} error={fileError} disabled={busy} />
      <InlineAlert tone="error" message={formError} />
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" loading={busy}>
          Replace file
        </Button>
      </div>
    </form>
  );
}

/* ═══ Paper preview ═════════════════════════════════════════════════════════ */

export function PaperPreview({
  paper,
  onClose,
  starred,
  isOwner,
  isAdmin,
  onStar,
  onDownload,
  onCopyLink,
  onEdit,
  onReplace,
  onDelete,
  onRestore,
  onReport,
}: {
  paper: PaperRow | null;
  onClose: () => void;
  starred: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  onStar: () => void;
  onDownload: () => void;
  onCopyLink: () => void;
  onEdit: () => void;
  onReplace: () => void;
  onDelete: () => void;
  onRestore: () => void;
  onReport: () => void;
}) {
  if (!paper) return null;
  const deleted = paper.status === "deleted";
  const canManage = isOwner || isAdmin;
  const downloads = paper.download_count ?? 0;
  const details: Array<[string, React.ReactNode]> = [
    ["Subject", paper.subject],
    ["Course code", paper.course_code],
    ["Exam", `${paper.exam_type} ${paper.year}`],
    ["Semester", semesterLabel(paper.semester)],
    ["Faculty", paper.faculty],
    ["Uploaded by", paper.uploader_name],
    ["Version", versionLabel(paper.version)],
    ["File size", formatBytes(paper.file_size)],
    ["Added", shortDate(paper.created_at)],
    ["Updated", timeAgo(paper.updated_at || paper.created_at)],
    ["Downloads", <span key="downloads" className="tabular">{downloads}</span>],
  ];

  return (
    <Modal open onClose={onClose} title={paperTitle(paper)} maxWidth="lg" sheet>
      {deleted ? <InlineAlert tone="error" className="mb-4" message="This paper is deleted. Only admins can see it." /> : null}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        {details.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-[var(--muted)]">{label}</dt>
            <dd className="mt-0.5 truncate text-sm text-[var(--text)]">{value || value === 0 ? value : <Missing label={`No ${label.toLowerCase()}`} />}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={onDownload} disabled={deleted}>
          <Download size={16} strokeWidth={1.5} aria-hidden="true" />
          Download
        </Button>
        <Button variant="secondary" onClick={onStar} aria-pressed={starred}>
          <Star size={16} strokeWidth={1.5} aria-hidden="true" className={starred ? "fill-current" : undefined} />
          Star
        </Button>
        <Button variant="ghost" onClick={onCopyLink}>
          <Link2 size={16} strokeWidth={1.5} aria-hidden="true" />
          Copy link
        </Button>
      </div>

      <div className="mt-5 border-t border-[var(--rule)] pt-4">
        {canManage && !deleted ? (
          <>
            <p className="text-caption">{isOwner ? "You uploaded this paper, so you can change it." : "As an admin you can change this paper."}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <Button variant="ghost" onClick={onEdit}>
                <Pencil size={16} strokeWidth={1.5} aria-hidden="true" />
                Edit details
              </Button>
              <Button variant="ghost" onClick={onReplace}>
                <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />
                Replace file
              </Button>
              <Button variant="danger-ghost" onClick={onDelete}>
                <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
                Delete
              </Button>
            </div>
          </>
        ) : null}
        {isAdmin && deleted ? (
          <Button variant="secondary" onClick={onRestore}>
            <RotateCcw size={16} strokeWidth={1.5} aria-hidden="true" />
            Restore paper
          </Button>
        ) : null}
        {!canManage && !deleted ? (
          <Button variant="ghost" onClick={onReport}>
            <Flag size={16} strokeWidth={1.5} aria-hidden="true" />
            Report a problem
          </Button>
        ) : null}
      </div>
    </Modal>
  );
}
