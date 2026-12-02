"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/Feedback";
import { FieldError, Input, Label, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";

export interface NewCircle {
  name: string;
  subject: string;
  description: string;
  isPublic: boolean;
}

/** Subjects the department's circles already use; the field still takes any text. */
const SUBJECTS = [
  "Organic Chemistry",
  "Inorganic Chemistry",
  "Physical Chemistry",
  "Analytical Chemistry",
  "Spectroscopy",
  "Labs",
  "Exams",
];

/**
 * Create circle: name, subject, description and public or private, each a 40px field,
 * with Create as the dialog's primary. A bottom sheet on phones; Esc returns focus.
 * `onCreate` resolves to an error sentence, or null when the circle was made.
 */
export function CreateCircleDialog({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (values: NewCircle) => Promise<string | null>;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Create circle" maxWidth="md" sheet>
      {/* Remounts on every open, so the form always starts empty */}
      {open ? <CreateCircleForm onClose={onClose} onCreate={onCreate} /> : null}
    </Modal>
  );
}

function CreateCircleForm({ onClose, onCreate }: { onClose: () => void; onCreate: (values: NewCircle) => Promise<string | null> }) {
  const id = useId();
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [nameError, setNameError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Name the circle.");
      return;
    }
    setNameError(null);
    setServerError(null);
    setSaving(true);
    const failure = await onCreate({ name: trimmed, subject: subject.trim(), description: description.trim(), isPublic });
    setSaving(false);
    if (failure) setServerError(failure);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div>
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="CY1020 Organic"
          maxLength={60}
          autoComplete="off"
          error={Boolean(nameError)}
          aria-describedby={nameError ? `${id}-name-error` : undefined}
        />
        <FieldError id={`${id}-name-error`}>{nameError}</FieldError>
      </div>

      <div>
        <Label htmlFor={`${id}-subject`}>Subject</Label>
        <Input
          id={`${id}-subject`}
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          placeholder="Organic Chemistry"
          list={`${id}-subjects`}
          maxLength={60}
          autoComplete="off"
        />
        <datalist id={`${id}-subjects`}>
          {SUBJECTS.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>
      </div>

      <div>
        <Label htmlFor={`${id}-description`}>Description</Label>
        <Textarea
          id={`${id}-description`}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Mechanisms, named reactions and the weekly problem sheet."
          rows={3}
          maxLength={240}
        />
      </div>

      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <label htmlFor={`${id}-public`} className="block text-sm font-medium text-[var(--text)]">
            Public
          </label>
          <p id={`${id}-public-hint`} className="text-xs text-[var(--muted)]">
            {isPublic ? "Anyone in the department can find and join it." : "Hidden from Discover. Only members can open it."}
          </p>
        </div>
        <input
          id={`${id}-public`}
          type="checkbox"
          role="switch"
          className="switch"
          checked={isPublic}
          onChange={(event) => setIsPublic(event.target.checked)}
          aria-describedby={`${id}-public-hint`}
        />
      </div>

      <InlineAlert message={serverError} />

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={saving}>
          Create
        </Button>
      </div>
    </form>
  );
}
