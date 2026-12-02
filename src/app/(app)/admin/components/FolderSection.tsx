"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { FieldError, Input, Label, Select } from "@/components/ui/Input";
import { Missing } from "@/components/ui/Kit";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { supabase } from "@/lib/supabase";
import type { ExamPaper, Folder, Profile, ResourceItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { folderTypeLabel, int, plural, type LogAction, type Source } from "./adminData";
import { BlockHead, RowMenu, RulesSkeleton, SourceError } from "./shared";
import { StoragePanel } from "./SystemSection";

interface FolderProps {
  folders: Source<Folder[]>;
  resources: Source<ResourceItem[]>;
  papers: Source<ExamPaper[]>;
  me: Profile;
  logAdminAction: LogAction;
}

type FolderRow = Folder & { depth: number; files: number };

const SEMESTERS = ["1", "2", "3", "4", "5", "6", "7", "8"];

/** Folders in tree order: each parent, then its children indented one step. */
function flatten(folders: Folder[]): Array<Folder & { depth: number }> {
  const byParent = new Map<string | null, Folder[]>();
  const ids = new Set(folders.map((folder) => folder.id));
  for (const folder of folders) {
    const parent = folder.parent_id && ids.has(folder.parent_id) ? folder.parent_id : null;
    byParent.set(parent, [...(byParent.get(parent) ?? []), folder]);
  }
  const out: Array<Folder & { depth: number }> = [];
  const walk = (parent: string | null, depth: number) => {
    for (const folder of (byParent.get(parent) ?? []).sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name))) {
      out.push({ ...folder, depth });
      walk(folder.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** The folder and every folder inside it, which the database deletes with it. */
function subtreeOf(folders: Folder[], id: string) {
  const ids = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const folder of folders) {
      if (folder.parent_id && ids.has(folder.parent_id) && !ids.has(folder.id)) {
        ids.add(folder.id);
        grew = true;
      }
    }
  }
  return ids;
}

/**
 * Folders: are the Vault and Past Papers folders right? 48px rows on rules with type, semester
 * and file count, a row menu for Rename and Delete, and New folder. Storage sits beside them.
 */
export default function FolderSection({ folders, resources, papers, me, logAdminAction }: FolderProps) {
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<FolderRow | null>(null);
  const [deleting, setDeleting] = useState<FolderRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of [...(resources.data ?? []), ...(papers.data ?? [])]) {
      if (row.folder_id && row.status !== "deleted") map.set(row.folder_id, (map.get(row.folder_id) ?? 0) + 1);
    }
    return map;
  }, [resources.data, papers.data]);
  const countsReady = Boolean(resources.data && papers.data);

  const rows = useMemo<FolderRow[] | null>(
    () => (folders.data ? flatten(folders.data).map((folder) => ({ ...folder, files: counts.get(folder.id) ?? 0 })) : null),
    [folders.data, counts],
  );

  const confirmDelete = async () => {
    const folder = deleting;
    if (!folder || !folders.data) return;
    setDeleteBusy(true);
    const { error } = await supabase.from("folders").delete().eq("id", folder.id);
    setDeleteBusy(false);
    if (error) {
      toast.error(`Couldn't delete ${folder.name}.`, { description: error.message });
      return;
    }
    const gone = subtreeOf(folders.data, folder.id);
    folders.set((current) => current.filter((candidate) => !gone.has(candidate.id)));
    /* The database sets the files' folder to none; mirror that so counts and the Vault agree. */
    const release = <T extends { folder_id?: string | null }>(list: T[]) =>
      list.map((row) => (row.folder_id && gone.has(row.folder_id) ? { ...row, folder_id: null } : row));
    resources.set(release);
    papers.set(release);
    setDeleting(null);
    toast(`Deleted the folder ${folder.name}.`);
    await logAdminAction("delete_folder", "folder", folder.id, { name: folder.name, files: folder.files });
  };

  const deleteDescription = (folder: FolderRow) => {
    const inside = folders.data ? subtreeOf(folders.data, folder.id).size - 1 : 0;
    const home = folder.type === "past_papers" ? "in Past Papers" : "in the Vault";
    const files = folder.files
      ? `${folder.name} holds ${plural(folder.files, "file")}; ${folder.files === 1 ? "it stays" : "they stay"} ${home} without a folder.`
      : `${folder.name} is empty.`;
    const nested = inside ? ` The ${plural(inside, "folder")} inside it ${inside === 1 ? "is" : "are"} deleted too.` : "";
    return `${files}${nested} This can't be undone.`;
  };

  return (
    <div className="grid grid-cols-12 gap-4">
      <section aria-labelledby="admin-folders" className="col-span-12 @min-[1060px]:col-span-8">
        <BlockHead title="Folders" id="admin-folders" meta={rows ? plural(rows.length, "folder") : undefined}>
          <Button variant="secondary" onClick={() => setCreating(true)} disabled={!folders.data}>
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
            New folder
          </Button>
        </BlockHead>

        <SourceError source={folders} what="folders" className="mb-3" />
        {!rows && !folders.error ? <RulesSkeleton count={6} label="Loading folders" pitch="h-12" disc={false} /> : null}
        {rows && !rows.length ? (
          <EmptyState
            title="No folders yet."
            action={
              <Button variant="secondary" size="sm" onClick={() => setCreating(true)}>
                New folder
              </Button>
            }
          />
        ) : null}

        {rows && rows.length ? (
          <>
            <div className="hidden @min-[640px]:block">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Type</th>
                    <th scope="col">Semester</th>
                    <th scope="col" className="n">
                      Files
                    </th>
                    <th scope="col" className="w-14">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((folder) => (
                    <tr key={folder.id}>
                      <td className="py-3.5">
                        <span className="block truncate text-sm font-medium text-[var(--text)]" style={{ paddingLeft: folder.depth * 20 }}>
                          {folder.name}
                        </span>
                      </td>
                      <td className="py-3.5 text-[var(--muted)]">{folderTypeLabel(folder.type)}</td>
                      <td className="py-3.5 tabular text-[var(--muted)]">{folder.semester ? `Semester ${folder.semester}` : <Missing label="No semester" />}</td>
                      <td className="n py-3.5 tabular text-[var(--text)]">{countsReady ? int(folder.files) : <Missing label="Not counted" />}</td>
                      <td className="py-0.5 pr-0">
                        <FolderMenu folder={folder} onRename={setRenaming} onDelete={setDeleting} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="border-t border-[var(--border)] @min-[640px]:hidden" aria-label="Folders">
              {rows.map((folder) => (
                <li key={folder.id} className="flex items-center gap-3 border-b border-[var(--rule)] py-1.5" style={{ paddingLeft: folder.depth * 16 }}>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate font-medium text-[var(--text)]">{folder.name}</span>
                      <span className="shrink-0 tabular text-[var(--text)]">{countsReady ? plural(folder.files, "file") : null}</span>
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      {[folderTypeLabel(folder.type), folder.semester ? `semester ${folder.semester}` : ""].filter(Boolean).join(", ")}
                    </p>
                  </div>
                  <FolderMenu folder={folder} onRename={setRenaming} onDelete={setDeleting} />
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <StoragePanel resources={resources} papers={papers} className="col-span-12 self-start @min-[1060px]:col-span-4" />

      <NewFolderDialog open={creating} onClose={() => setCreating(false)} folders={folders} me={me} logAdminAction={logAdminAction} />
      <RenameDialog folder={renaming} onClose={() => setRenaming(null)} folders={folders} logAdminAction={logAdminAction} />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => (deleteBusy ? undefined : setDeleting(null))}
        onConfirm={() => void confirmDelete()}
        loading={deleteBusy}
        title={deleting ? `Delete the folder ${deleting.name}?` : "Delete folder"}
        description={deleting ? deleteDescription(deleting) : ""}
        confirmLabel="Delete folder"
      />
    </div>
  );
}

function FolderMenu({ folder, onRename, onDelete }: { folder: FolderRow; onRename: (folder: FolderRow) => void; onDelete: (folder: FolderRow) => void }) {
  return (
    <RowMenu
      label={`Actions for ${folder.name}`}
      items={[
        { label: "Rename", icon: Pencil, onSelect: () => onRename(folder) },
        { label: "Delete folder", icon: Trash2, danger: true, onSelect: () => onDelete(folder) },
      ]}
    />
  );
}

function nameError(message: string, name: string) {
  return /duplicate|unique|23505/i.test(message) ? `There is already a folder called ${name} here.` : `Couldn't save the folder. ${message}`;
}

/* ─── New folder ───────────────────────────────────────────────────────────── */

function NewFolderDialog({
  open,
  onClose,
  folders,
  me,
  logAdminAction,
}: {
  open: boolean;
  onClose: () => void;
  folders: Source<Folder[]>;
  me: Profile;
  logAdminAction: LogAction;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<Folder["type"]>("general");
  const [semester, setSemester] = useState("");
  const [parent, setParent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (saving) return;
    setName("");
    setType("general");
    setSemester("");
    setParent("");
    setError(null);
    onClose();
  };

  const parents = useMemo(() => (folders.data ? flatten(folders.data).filter((folder) => folder.type === type) : []), [folders.data, type]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Name the folder.");
      return;
    }
    setSaving(true);
    setError(null);
    const { data, error: insertError } = await supabase
      .from("folders")
      .insert({ name: trimmed, type, semester: semester || null, parent_id: parent || null, created_by: me.id })
      .select("*")
      .single();
    setSaving(false);
    if (insertError || !data) {
      setError(nameError(insertError?.message ?? "", trimmed));
      return;
    }
    folders.set((current) => [...current, data as Folder]);
    toast(`Created the folder ${trimmed}.`);
    close();
    await logAdminAction("create_folder", "folder", (data as Folder).id, { name: trimmed, type });
  };

  return (
    <Modal open={open} onClose={close} title="New folder" sheet>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <Label htmlFor="admin-folder-name">Name</Label>
        <Input
          id="admin-folder-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={Boolean(error)}
          aria-describedby={error ? "admin-folder-error" : undefined}
          placeholder="Organic Chemistry II"
          maxLength={80}
        />
        <FieldError id="admin-folder-error">{error}</FieldError>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="admin-folder-type">Type</Label>
            <Select
              id="admin-folder-type"
              value={type}
              onChange={(event) => {
                setType(event.target.value as Folder["type"]);
                setParent("");
              }}
            >
              <option value="general">General</option>
              <option value="past_papers">Past papers</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="admin-folder-semester">Semester</Label>
            <Select id="admin-folder-semester" value={semester} onChange={(event) => setSemester(event.target.value)}>
              <option value="">None</option>
              {SEMESTERS.map((value) => (
                <option key={value} value={value}>
                  {`Semester ${value}`}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="mt-4">
          <Label htmlFor="admin-folder-parent">Inside</Label>
          <Select id="admin-folder-parent" value={parent} onChange={(event) => setParent(event.target.value)}>
            <option value="">The top level</option>
            {parents.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            Create folder
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ─── Rename ───────────────────────────────────────────────────────────────── */

function RenameDialog({
  folder,
  onClose,
  folders,
  logAdminAction,
}: {
  folder: FolderRow | null;
  onClose: () => void;
  folders: Source<Folder[]>;
  logAdminAction: LogAction;
}) {
  return folder ? <RenameForm key={folder.id} folder={folder} onClose={onClose} folders={folders} logAdminAction={logAdminAction} /> : null;
}

function RenameForm({ folder, onClose, folders, logAdminAction }: { folder: FolderRow; onClose: () => void; folders: Source<Folder[]>; logAdminAction: LogAction }) {
  const [name, setName] = useState(folder.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (!saving) onClose();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Name the folder.");
      return;
    }
    if (trimmed === folder.name) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    const { error: updateError } = await supabase.from("folders").update({ name: trimmed }).eq("id", folder.id);
    setSaving(false);
    if (updateError) {
      setError(nameError(updateError.message, trimmed));
      return;
    }
    folders.set((current) => current.map((candidate) => (candidate.id === folder.id ? { ...candidate, name: trimmed } : candidate)));
    toast(`Renamed ${folder.name} to ${trimmed}.`);
    onClose();
    await logAdminAction("rename_folder", "folder", folder.id, { previous: folder.name, name: trimmed });
  };

  return (
    <Modal open onClose={close} title={`Rename ${folder.name}`} maxWidth="sm" sheet>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <Label htmlFor="admin-rename">Name</Label>
        <Input
          id="admin-rename"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onFocus={(event) => event.currentTarget.select()}
          error={Boolean(error)}
          aria-describedby={error ? "admin-rename-error" : undefined}
          maxLength={80}
        />
        <FieldError id="admin-rename-error">{error}</FieldError>
        <div className={cn("mt-6 flex justify-end gap-2")}>
          <Button variant="secondary" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
