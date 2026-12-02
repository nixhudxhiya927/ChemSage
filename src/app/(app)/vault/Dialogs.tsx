"use client";

import { useId, useMemo, useRef, useState } from "react";
import { FileUp } from "lucide-react";
import type { ResourceItem } from "@/lib/types";
import { categoryLabel, courseShort } from "@/lib/labels";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/Feedback";
import { FieldError, Input, Label, Select, Textarea } from "@/components/ui/Input";
import { ProgressBar } from "@/components/ui/Kit";
import { Modal } from "@/components/ui/Modal";
import { storagePath, uploadWithProgress, type UploadHandle } from "./upload";
import {
  CATEGORIES,
  COURSE_CODES,
  MAX_FILE_BYTES,
  MAX_FILE_MB,
  RESOURCE_COLUMNS,
  SEMESTERS,
  SUBJECTS,
  descendantIds,
  folderLabel,
  folderPath,
  isTopCustom,
  isTopSemester,
  megabytes,
  nextVersion,
  sizeText,
  toResource,
  versionLabel,
  type Category,
  type Location,
  type VaultFolder,
} from "./lib";

const parseTags = (value: string) =>
  Array.from(new Set(value.split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean)));

/** Every folder as a destination, labelled with its parents and sorted the way the rail reads. */
function folderChoices(folders: VaultFolder[], exclude = new Set<string>()) {
  return folders
    .filter((folder) => !exclude.has(folder.id))
    .map((folder) => ({ id: folder.id, label: folderLabel(folders, folder.id) }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

function Field({ id, label, error, hint, children, className }: { id: string; label: string; error?: string | null; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error ? <p className="mt-1 text-xs text-[var(--muted)]">{hint}</p> : null}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

function CourseList({ id }: { id: string }) {
  return (
    <datalist id={id}>
      {COURSE_CODES.map((code) => (
        <option key={code} value={code}>
          {courseShort(code)}
        </option>
      ))}
    </datalist>
  );
}

/* ═══ Upload notes ══════════════════════════════════════════════════════════ */

export function UploadDialog({
  profileId,
  folders,
  defaults,
  onClose,
  onUploaded,
}: {
  profileId: string;
  folders: VaultFolder[];
  defaults: { folderId: string | null; semester: string };
  onClose: () => void;
  onUploaded: (file: ResourceItem, path: string) => void;
}) {
  const ids = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const handleRef = useRef<UploadHandle | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState("");
  const [course, setCourse] = useState("");
  const [category, setCategory] = useState<Category>("Notes");
  const [folderId, setFolderId] = useState(defaults.folderId ?? "");
  const [semester, setSemester] = useState(defaults.semester);
  const [subject, setSubject] = useState("");
  const [tags, setTags] = useState("");
  const [description, setDescription] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const choices = useMemo(() => folderChoices(folders), [folders]);
  const busy = progress !== null;

  const pick = (picked?: File | null) => {
    if (!picked) return;
    if (picked.size > MAX_FILE_BYTES) {
      setFile(null);
      setFileError(`This file is ${megabytes(picked.size)}. The limit is ${MAX_FILE_MB} MB.`);
      return;
    }
    setFileError(null);
    setFile(picked);
    if (!title.trim()) setTitle(picked.name.replace(/\.[^.]+$/, ""));
  };

  const close = () => {
    handleRef.current?.abort();
    onClose();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    let invalid = false;
    if (!file) {
      setFileError("Choose a file to upload.");
      invalid = true;
    }
    if (!title.trim()) {
      setTitleError("Add a title.");
      invalid = true;
    }
    if (invalid || !file) return;

    setFormError(null);
    setProgress(0);
    const path = storagePath(file.name);
    const handle = uploadWithProgress("resources", path, file, setProgress);
    handleRef.current = handle;
    const { error } = await handle.done;
    handleRef.current = null;
    if (error) {
      setProgress(null);
      if (error !== "Upload cancelled.") setFormError(error);
      return;
    }

    const { data: urlData } = supabase.storage.from("resources").getPublicUrl(path);
    const { data, error: insertError } = await supabase
      .from("resources")
      .insert({
        title: title.trim(),
        category,
        file_url: urlData.publicUrl,
        file_type: file.type || "application/octet-stream",
        file_size: file.size,
        uploaded_by: profileId,
        tags: parseTags(tags),
        download_count: 0,
        version: "1.0",
        status: "active",
        folder_id: folderId || null,
        subject: subject || null,
        course_code: course.trim().toUpperCase() || null,
        semester: semester || null,
        description: description.trim() || null,
      })
      .select(RESOURCE_COLUMNS)
      .single();
    if (insertError || !data) {
      await supabase.storage.from("resources").remove([path]);
      setProgress(null);
      setFormError(insertError?.message ?? "Couldn't save the file. Try again.");
      return;
    }
    onUploaded(toResource(data as Parameters<typeof toResource>[0]), path);
  };

  return (
    <Modal open onClose={close} title="Upload notes" maxWidth="lg" sheet>
      <form onSubmit={submit} noValidate className="space-y-4">
        <div>
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              pick(event.dataTransfer.files?.[0]);
            }}
            aria-describedby={fileError ? `${ids}-file-error` : undefined}
            className={cn(
              "flex min-h-24 w-full items-center gap-4 rounded-[var(--radius-inner)] border border-dashed px-4 py-4 text-left transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)] disabled:cursor-not-allowed disabled:opacity-50",
              fileError ? "border-[var(--negative)]" : dragging ? "border-[var(--control-strong)] bg-[var(--surface)]" : "border-[var(--control)] hover:border-[var(--control-strong)] hover:bg-[var(--surface)]",
            )}
          >
            <FileUp size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
            {file ? (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-[var(--text)]">{file.name}</span>
                <span className="block text-xs text-[var(--muted)]">
                  <span className="tabular">{sizeText(file.size) || "0 KB"}</span>. Choose another file
                </span>
              </span>
            ) : (
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-[var(--text)]">Choose a file or drop it here</span>
                <span className="block text-xs text-[var(--muted)]">Up to {MAX_FILE_MB} MB</span>
              </span>
            )}
          </button>
          <FieldError id={`${ids}-file-error`}>{fileError}</FieldError>
        </div>

        <Field id={`${ids}-title`} label="Title" error={titleError}>
          <Input
            id={`${ids}-title`}
            value={title}
            error={Boolean(titleError)}
            aria-describedby={titleError ? `${ids}-title-error` : undefined}
            onChange={(event) => {
              setTitle(event.target.value);
              if (titleError) setTitleError(null);
            }}
            placeholder="Aldol condensation, mechanism notes"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${ids}-course`} label="Course">
            <Input id={`${ids}-course`} list={`${ids}-courses`} value={course} onChange={(event) => setCourse(event.target.value)} placeholder="CY1020" />
            <CourseList id={`${ids}-courses`} />
          </Field>
          <Field id={`${ids}-category`} label="Category">
            <Select id={`${ids}-category`} value={category} onChange={(event) => setCategory(event.target.value as Category)}>
              {CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {categoryLabel(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={`${ids}-folder`} label="Folder">
            <Select
              id={`${ids}-folder`}
              value={folderId}
              onChange={(event) => {
                const next = event.target.value;
                setFolderId(next);
                const top = next ? folderPath(folders, next)[0] : null;
                if (top?.semester) setSemester(top.semester);
              }}
            >
              <option value="">No folder (All files)</option>
              {choices.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={`${ids}-semester`} label="Semester">
            <Select id={`${ids}-semester`} value={semester} onChange={(event) => setSemester(event.target.value)}>
              <option value="">No semester</option>
              {SEMESTERS.map((value) => (
                <option key={value} value={value}>
                  Semester {value}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={`${ids}-subject`} label="Subject">
            <Select id={`${ids}-subject`} value={subject} onChange={(event) => setSubject(event.target.value)}>
              <option value="">No subject</option>
              {SUBJECTS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={`${ids}-tags`} label="Tags" hint="Separate tags with commas">
            <Input id={`${ids}-tags`} value={tags} onChange={(event) => setTags(event.target.value)} placeholder="mechanisms, carbonyl" />
          </Field>
        </div>

        <Field id={`${ids}-description`} label="Description">
          <Textarea id={`${ids}-description`} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What the file covers" />
        </Field>

        {progress !== null ? (
          <ProgressBar value={progress} max={100} label="Upload progress" startLabel={progress >= 100 ? "Saving" : "Uploading"} endLabel={`${progress}%`} />
        ) : null}
        <InlineAlert tone="error" message={formError} />

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy}>
            Upload
          </Button>
        </div>
        {/* Last in the form, so the dialog's first focus lands on the file button, not this */}
        <input
          ref={inputRef}
          type="file"
          hidden
          tabIndex={-1}
          onChange={(event) => {
            pick(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </form>
    </Modal>
  );
}

/* ═══ New folder ════════════════════════════════════════════════════════════ */

export function NewFolderDialog({
  profileId,
  isAdmin,
  folders,
  location,
  onClose,
  onCreated,
}: {
  profileId: string;
  isAdmin: boolean;
  folders: VaultFolder[];
  location: Location;
  onClose: () => void;
  onCreated: (folder: VaultFolder) => void;
}) {
  const ids = useId();
  const initialPlace =
    location.kind === "folder" ? `in:${location.id}` : location.kind === "semester" ? `sem:${location.semester}` : isAdmin ? "top" : "sem:1";
  const [name, setName] = useState("");
  const [place, setPlace] = useState(initialPlace);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const choices = useMemo(() => folderChoices(folders), [folders]);

  const target = () => {
    if (place === "top") return { parent: null as string | null, semester: null as string | null };
    if (place.startsWith("sem:")) return { parent: null, semester: place.slice(4) };
    const parent = place.slice(3);
    return { parent, semester: folderPath(folders, parent)[0]?.semester ?? null };
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Name the folder.");
      return;
    }
    const { parent, semester } = target();
    const siblings = folders.filter((folder) =>
      parent ? folder.parent_id === parent : semester ? isTopSemester(folder) && folder.semester === semester : isTopCustom(folder),
    );
    if (siblings.some((folder) => folder.name.toLowerCase() === trimmed.toLowerCase())) {
      setError(`A folder called ${trimmed} is already there.`);
      return;
    }
    setSaving(true);
    const { data, error: insertError } = await supabase
      .from("folders")
      .insert({ name: trimmed, parent_id: parent, created_by: profileId, type: "general", semester })
      .select("*")
      .single();
    setSaving(false);
    if (insertError || !data) {
      setError(insertError?.message ?? "Couldn't create the folder. Try again.");
      return;
    }
    onCreated(data as VaultFolder);
  };

  return (
    <Modal open onClose={onClose} title="New folder" maxWidth="sm" sheet>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id={`${ids}-name`} label="Name" error={error}>
          <Input
            id={`${ids}-name`}
            value={name}
            error={Boolean(error)}
            aria-describedby={error ? `${ids}-name-error` : undefined}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Spectroscopy problem sets"
          />
        </Field>
        <Field id={`${ids}-place`} label="Location" hint={isAdmin ? undefined : "Top-level folders are added by admins."}>
          <Select id={`${ids}-place`} value={place} onChange={(event) => setPlace(event.target.value)}>
            {isAdmin ? <option value="top">Folders, top level</option> : null}
            <optgroup label="Semesters">
              {SEMESTERS.map((value) => (
                <option key={value} value={`sem:${value}`}>
                  Semester {value}
                </option>
              ))}
            </optgroup>
            {choices.length ? (
              <optgroup label="Inside a folder">
                {choices.map((choice) => (
                  <option key={choice.id} value={`in:${choice.id}`}>
                    {choice.label}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </Select>
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            Create
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ═══ Edit details ══════════════════════════════════════════════════════════ */

export type EditableFields = Pick<ResourceItem, "title" | "category" | "tags" | "subject" | "course_code" | "semester" | "description" | "updated_at">;

export function EditDialog({ file, onClose, onSaved }: { file: ResourceItem; onClose: () => void; onSaved: (previous: EditableFields, next: EditableFields) => void }) {
  const ids = useId();
  const [title, setTitle] = useState(file.title);
  const [category, setCategory] = useState<Category>(file.category);
  const [course, setCourse] = useState(file.course_code ?? "");
  const [semester, setSemester] = useState(file.semester ?? "");
  const [subject, setSubject] = useState(file.subject ?? "");
  const [tags, setTags] = useState((file.tags ?? []).join(", "));
  const [description, setDescription] = useState(file.description ?? "");
  const [titleError, setTitleError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      setTitleError("Add a title.");
      return;
    }
    const previous: EditableFields = {
      title: file.title,
      category: file.category,
      tags: file.tags ?? [],
      subject: file.subject,
      course_code: file.course_code,
      semester: file.semester,
      description: file.description,
      updated_at: file.updated_at,
    };
    const next: EditableFields = {
      title: title.trim(),
      category,
      tags: parseTags(tags),
      subject: subject || undefined,
      course_code: course.trim().toUpperCase() || undefined,
      semester: semester || undefined,
      description: description.trim() || undefined,
      updated_at: new Date().toISOString(),
    };
    setSaving(true);
    const { error } = await supabase
      .from("resources")
      .update({
        ...next,
        subject: next.subject ?? null,
        course_code: next.course_code ?? null,
        semester: next.semester ?? null,
        description: next.description ?? null,
      })
      .eq("id", file.id);
    setSaving(false);
    if (error) {
      setFormError(error.message);
      return;
    }
    onSaved(previous, next);
  };

  return (
    <Modal open onClose={onClose} title="Edit details" maxWidth="lg" sheet>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id={`${ids}-title`} label="Title" error={titleError}>
          <Input
            id={`${ids}-title`}
            value={title}
            error={Boolean(titleError)}
            aria-describedby={titleError ? `${ids}-title-error` : undefined}
            onChange={(event) => {
              setTitle(event.target.value);
              if (titleError) setTitleError(null);
            }}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${ids}-course`} label="Course">
            <Input id={`${ids}-course`} list={`${ids}-courses`} value={course} onChange={(event) => setCourse(event.target.value)} placeholder="CY1020" />
            <CourseList id={`${ids}-courses`} />
          </Field>
          <Field id={`${ids}-category`} label="Category">
            <Select id={`${ids}-category`} value={category} onChange={(event) => setCategory(event.target.value as Category)}>
              {CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {categoryLabel(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={`${ids}-semester`} label="Semester">
            <Select id={`${ids}-semester`} value={semester} onChange={(event) => setSemester(event.target.value)}>
              <option value="">No semester</option>
              {SEMESTERS.map((value) => (
                <option key={value} value={value}>
                  Semester {value}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={`${ids}-subject`} label="Subject">
            <Select id={`${ids}-subject`} value={subject} onChange={(event) => setSubject(event.target.value)}>
              <option value="">No subject</option>
              {SUBJECTS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
              {subject && !(SUBJECTS as readonly string[]).includes(subject) ? <option value={subject}>{subject}</option> : null}
            </Select>
          </Field>
        </div>
        <Field id={`${ids}-tags`} label="Tags" hint="Separate tags with commas">
          <Input id={`${ids}-tags`} value={tags} onChange={(event) => setTags(event.target.value)} />
        </Field>
        <Field id={`${ids}-description`} label="Description">
          <Textarea id={`${ids}-description`} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <InlineAlert tone="error" message={formError} />
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            Save changes
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ═══ Replace file: a new version, the old one kept in the history ══════════ */

export function ReplaceDialog({
  file,
  profileId,
  onClose,
  onReplaced,
}: {
  file: ResourceItem;
  profileId: string;
  onClose: () => void;
  onReplaced: (version: string) => void;
}) {
  const ids = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const handleRef = useRef<UploadHandle | null>(null);
  const [picked, setPicked] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const busy = progress !== null;
  const next = nextVersion(file.version);

  const pick = (candidate?: File | null) => {
    if (!candidate) return;
    if (candidate.size > MAX_FILE_BYTES) {
      setPicked(null);
      setFileError(`This file is ${megabytes(candidate.size)}. The limit is ${MAX_FILE_MB} MB.`);
      return;
    }
    setFileError(null);
    setPicked(candidate);
  };

  const close = () => {
    handleRef.current?.abort();
    onClose();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!picked) {
      setFileError("Choose the new file.");
      return;
    }
    setFormError(null);
    setProgress(0);
    const path = storagePath(picked.name);
    const handle = uploadWithProgress("resources", path, picked, setProgress);
    handleRef.current = handle;
    const { error } = await handle.done;
    handleRef.current = null;
    if (error) {
      setProgress(null);
      if (error !== "Upload cancelled.") setFormError(error);
      return;
    }
    const { data: urlData } = supabase.storage.from("resources").getPublicUrl(path);
    const current = versionLabel(file.version);

    // Keep the outgoing file in the history if it isn't there yet, then record the new version
    const { data: existing } = await supabase.from("resource_versions").select("id, version").eq("resource_id", file.id);
    const known = Array.isArray(existing) && existing.some((row: { version?: string }) => versionLabel(row.version) === current);
    const rows = [
      ...(known
        ? []
        : [{ resource_id: file.id, version: current, file_url: file.file_url, file_size: file.file_size ?? null, changed_by: profileId, change_note: null, created_at: file.updated_at || file.created_at }]),
      { resource_id: file.id, version: next, file_url: urlData.publicUrl, file_size: picked.size, changed_by: profileId, change_note: note.trim() || null },
    ];
    const { error: historyError } = await supabase.from("resource_versions").insert(rows);
    if (historyError) {
      await supabase.storage.from("resources").remove([path]);
      setProgress(null);
      setFormError(historyError.message);
      return;
    }
    const { error: updateError } = await supabase
      .from("resources")
      .update({ file_url: urlData.publicUrl, file_size: picked.size, file_type: picked.type || file.file_type, version: next, updated_at: new Date().toISOString() })
      .eq("id", file.id);
    if (updateError) {
      setProgress(null);
      setFormError(updateError.message);
      return;
    }
    onReplaced(next);
  };

  return (
    <Modal open onClose={close} title="Replace file" maxWidth="sm" sheet>
      <form onSubmit={submit} noValidate className="space-y-4">
        <p className="text-body">
          {file.title} becomes version <span className="tabular">{next}</span>. Version <span className="tabular">{versionLabel(file.version)}</span> stays in the history.
        </p>
        <div>
          <Button variant="secondary" onClick={() => inputRef.current?.click()} disabled={busy} aria-describedby={fileError ? `${ids}-file-error` : undefined}>
            <FileUp size={16} strokeWidth={1.5} aria-hidden="true" />
            {picked ? "Choose another file" : "Choose the new file"}
          </Button>
          {picked ? (
            <p className="mt-2 truncate text-sm text-[var(--text)]">
              {picked.name} <span className="tabular text-[var(--muted)]">{sizeText(picked.size)}</span>
            </p>
          ) : null}
          <FieldError id={`${ids}-file-error`}>{fileError}</FieldError>
        </div>
        <Field id={`${ids}-note`} label="What changed">
          <Input id={`${ids}-note`} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Fixed arrow-pushing in step 3" />
        </Field>
        {progress !== null ? (
          <ProgressBar value={progress} max={100} label="Upload progress" startLabel={progress >= 100 ? "Saving" : "Uploading"} endLabel={`${progress}%`} />
        ) : null}
        <InlineAlert tone="error" message={formError} />
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy}>
            Replace
          </Button>
        </div>
        <input
          ref={inputRef}
          type="file"
          hidden
          tabIndex={-1}
          onChange={(event) => {
            pick(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </form>
    </Modal>
  );
}

/* ═══ Move to: a destination tree ═══════════════════════════════════════════ */

export interface MoveSubject {
  files: Array<{ id: string; title: string; folder_id?: string | null }>;
  folders: VaultFolder[];
}

export function MoveDialog({
  subject,
  folders,
  onClose,
  onMove,
}: {
  subject: MoveSubject;
  folders: VaultFolder[];
  onClose: () => void;
  onMove: (destination: string | null) => Promise<string | null>;
}) {
  const name = useId();
  const total = subject.files.length + subject.folders.length;
  const title =
    total === 1 ? `Move ${subject.files[0]?.title ?? subject.folders[0]?.name ?? ""}` : `Move ${subject.files.length && !subject.folders.length ? `${total} files` : `${total} selected`}`;

  // A folder can't go inside itself or anything below it
  const blocked = useMemo(() => {
    const set = new Set<string>();
    for (const folder of subject.folders) {
      set.add(folder.id);
      descendantIds(folders, folder.id).forEach((id) => set.add(id));
    }
    return set;
  }, [folders, subject.folders]);

  const parents = new Set<string>([
    ...subject.files.map((file) => file.folder_id ?? ""),
    ...subject.folders.map((folder) => folder.parent_id ?? ""),
  ]);
  const current = parents.size === 1 ? [...parents][0] : null;
  const [choice, setChoice] = useState<string>(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // The tree: semesters first, then the top-level folders, each with its folders below
  const rows = useMemo(() => {
    const out: Array<{ key: string; value: string | null; label: string; depth: number; heading?: boolean }> = [];
    const walk = (parent: string, depth: number) => {
      folders
        .filter((folder) => folder.parent_id === parent && !blocked.has(folder.id))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        .forEach((folder) => {
          out.push({ key: folder.id, value: folder.id, label: folder.name, depth });
          walk(folder.id, depth + 1);
        });
    };
    const semesters = Array.from(new Set(folders.filter(isTopSemester).map((folder) => folder.semester ?? ""))).sort((a, b) => Number(a) - Number(b));
    for (const semester of semesters) {
      const tops = folders.filter((folder) => isTopSemester(folder) && folder.semester === semester && !blocked.has(folder.id));
      if (!tops.length) continue;
      out.push({ key: `sem-${semester}`, value: null, label: `Semester ${semester}`, depth: 0, heading: true });
      tops
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        .forEach((folder) => {
          out.push({ key: folder.id, value: folder.id, label: folder.name, depth: 1 });
          walk(folder.id, 2);
        });
    }
    const customs = folders.filter((folder) => isTopCustom(folder) && !blocked.has(folder.id));
    if (customs.length) {
      out.push({ key: "custom", value: null, label: "Folders", depth: 0, heading: true });
      customs
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        .forEach((folder) => {
          out.push({ key: folder.id, value: folder.id, label: folder.name, depth: 1 });
          walk(folder.id, 2);
        });
    }
    return out;
  }, [folders, blocked]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const failure = await onMove(choice || null);
    setSaving(false);
    if (failure) setError(failure);
  };

  const option = (value: string, label: string, depth: number) => {
    const isCurrent = current === value;
    return (
      <label
        key={value || "root"}
        className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-inner)] pr-3 transition-colors duration-[var(--t-ui)] hover:bg-[var(--hover)]"
        style={{ paddingLeft: 12 + depth * 20 }}
      >
        <input type="radio" name={name} value={value} checked={choice === value} onChange={() => setChoice(value)} />
        <span className="min-w-0 flex-1 truncate text-sm text-[var(--text)]">{label}</span>
        {isCurrent ? <Badge>Current</Badge> : null}
      </label>
    );
  };

  return (
    <Modal open onClose={onClose} title={title} maxWidth="md" sheet>
      <form onSubmit={submit} className="space-y-4">
        <fieldset>
          <legend className="mb-2 text-sm text-[var(--muted)]">Choose where {total === 1 ? "it goes" : "they go"}.</legend>
          <div className="-mx-2 max-h-[50dvh] overflow-y-auto px-2">
            {option("", "All files", 0)}
            {rows.map((row) =>
              row.heading ? (
                <p key={row.key} className="px-3 pb-1 pt-3 text-xs text-[var(--muted)]">
                  {row.label}
                </p>
              ) : (
                option(row.value ?? "", row.label, row.depth)
              ),
            )}
          </div>
        </fieldset>
        <InlineAlert tone="error" message={error} />
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving} disabled={current !== null && choice === current}>
            Move
          </Button>
        </div>
      </form>
    </Modal>
  );
}
