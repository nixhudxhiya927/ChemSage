"use client";

import { useRef, useState } from "react";
import { BondSwatch, type BondKind } from "@/components/bond/BondLine";
import { Button } from "@/components/ui/Button";
import { FieldError, Input, Label, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import type { ScheduleEntry } from "@/lib/types";
import { cn, minutesOf } from "@/lib/utils";
import { DAYS, describeEntry, type DayName } from "./model";

export type EntryType = ScheduleEntry["type"];

export interface ClassForm {
  subject: string;
  type: EntryType;
  room_no: string;
  day_of_week: DayName;
  start_time: string;
  end_time: string;
}

const TYPES: EntryType[] = ["Lecture", "Lab", "Tutorial"];

/**
 * Add a class / Edit class: a 448px dialog (a bottom sheet on phones). Course, the type as
 * three bond pills, day, start and end on one row, room. A clash shows as red words naming
 * the other class as soon as the times overlap; Save class stays enabled. Delete class is red
 * words in edit mode and hands over to a confirm.
 */
export function ClassDialog({
  open,
  formKey,
  seed,
  editing,
  entries,
  viewerId,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  /** Changes on every open, so the form starts from its seed each time */
  formKey: number;
  seed: ClassForm;
  editing: ScheduleEntry | null;
  entries: ScheduleEntry[];
  viewerId?: string;
  onClose: () => void;
  onSave: (form: ClassForm) => Promise<boolean>;
  onDelete: (entry: ScheduleEntry) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={editing ? "Edit class" : "Add a class"} maxWidth="md" sheet>
      <ClassFormBody
        key={formKey}
        seed={seed}
        editing={editing}
        entries={entries}
        viewerId={viewerId}
        onClose={onClose}
        onSave={onSave}
        onDelete={onDelete}
      />
    </Modal>
  );
}

function ClassFormBody({
  seed,
  editing,
  entries,
  viewerId,
  onClose,
  onSave,
  onDelete,
}: {
  seed: ClassForm;
  editing: ScheduleEntry | null;
  entries: ScheduleEntry[];
  viewerId?: string;
  onClose: () => void;
  onSave: (form: ClassForm) => Promise<boolean>;
  onDelete: (entry: ScheduleEntry) => void;
}) {
  const [form, setForm] = useState<ClassForm>(seed);
  const [touched, setTouched] = useState({ subject: false, room: false });
  const [saving, setSaving] = useState(false);
  /** A save was tried: an empty time field now says so */
  const [tried, setTried] = useState(false);

  const start = minutesOf(form.start_time);
  const end = minutesOf(form.end_time);
  const timesSet = Boolean(form.start_time && form.end_time);
  const timesInvalid = timesSet && end <= start;
  const timesMissing = tried && !timesSet;
  const timeError = timesInvalid ? "End must be after start." : timesMissing ? "Set a start and an end time." : null;
  const subjectMissing = touched.subject && !form.subject.trim();
  const roomMissing = touched.room && !form.room_no.trim();

  /** Classes on the chosen day whose times overlap the form's times. */
  const clashes =
    timesSet && !timesInvalid
      ? entries
          .filter((entry) => entry.day_of_week === form.day_of_week && entry.id !== editing?.id)
          .filter((entry) => minutesOf(entry.start_time) < end && minutesOf(entry.end_time) > start)
          .sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time))
      : [];

  const set = <K extends keyof ClassForm>(key: K, value: ClassForm[K]) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setTouched({ subject: true, room: true });
    setTried(true);
    let firstInvalid: string | null = null;
    if (!form.subject.trim()) firstInvalid = "class-subject";
    else if (!form.start_time) firstInvalid = "class-start";
    else if (!form.end_time || timesInvalid) firstInvalid = "class-end";
    else if (!form.room_no.trim()) firstInvalid = "class-room";
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    setSaving(true);
    const ok = await onSave({ ...form, subject: form.subject.trim(), room_no: form.room_no.trim() });
    setSaving(false);
    if (ok) onClose();
  };

  const addedByOther = editing?.user && viewerId && editing.user.id !== viewerId ? editing.user.name : null;

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div>
        <Label htmlFor="class-subject">Course</Label>
        <Input
          id="class-subject"
          value={form.subject}
          maxLength={120}
          placeholder="CY1031 Physical Chemistry"
          autoComplete="off"
          error={subjectMissing}
          aria-describedby={subjectMissing ? "class-subject-error" : undefined}
          onChange={(event) => set("subject", event.target.value)}
          onBlur={() => setTouched((current) => ({ ...current, subject: true }))}
        />
        <FieldError id="class-subject-error">{subjectMissing ? "Give the class a course." : null}</FieldError>
      </div>

      <TypePicker value={form.type} onChange={(type) => set("type", type)} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <Label htmlFor="class-day">Day</Label>
          <Select id="class-day" value={form.day_of_week} onChange={(event) => set("day_of_week", event.target.value as DayName)}>
            {DAYS.map((day) => (
              <option key={day} value={day}>
                {day}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0">
          <Label htmlFor="class-start">Start</Label>
          <Input
            id="class-start"
            type="time"
            step={300}
            value={form.start_time}
            error={timesMissing && !form.start_time}
            aria-describedby={timesMissing && !form.start_time ? "class-end-error" : undefined}
            onChange={(event) => set("start_time", event.target.value)}
          />
        </div>
        <div className="min-w-0">
          <Label htmlFor="class-end">End</Label>
          <Input
            id="class-end"
            type="time"
            step={300}
            value={form.end_time}
            error={timesInvalid || (timesMissing && !form.end_time)}
            aria-describedby={timeError ? "class-end-error" : undefined}
            onChange={(event) => set("end_time", event.target.value)}
          />
        </div>
        {timeError ? (
          <div className="col-span-full -mt-1">
            <FieldError id="class-end-error">{timeError}</FieldError>
          </div>
        ) : null}
      </div>

      <div>
        <Label htmlFor="class-room">Room</Label>
        <Input
          id="class-room"
          value={form.room_no}
          maxLength={60}
          placeholder="Lab D"
          autoComplete="off"
          error={roomMissing}
          aria-describedby={roomMissing ? "class-room-error" : undefined}
          onChange={(event) => set("room_no", event.target.value)}
          onBlur={() => setTouched((current) => ({ ...current, room: true }))}
        />
        <FieldError id="class-room-error">{roomMissing ? "Give the class a room." : null}</FieldError>
      </div>

      {addedByOther ? <p className="text-xs text-[var(--muted)]">Added by {addedByOther}. Changes show for everyone in the batch.</p> : null}

      <p role="status" aria-live="polite" className={cn("text-sm text-[var(--negative)]", clashes.length ? "animate-fade-in" : "sr-only")}>
        {clashes.length ? `This overlaps ${clashes.map(describeEntry).join(" and ")}.` : ""}
      </p>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {editing ? (
          <Button variant="danger-ghost" className="-ml-4 mr-auto" onClick={() => onDelete(editing)}>
            Delete class
          </Button>
        ) : null}
        <Button variant="secondary" className={editing ? undefined : "ml-auto"} onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={saving}>
          Save class
        </Button>
      </div>
    </form>
  );
}

/* ═══ Type picker ════════════════════════════════════════════════════════════
 * A radiogroup of three 38px pills (in 44px boxes), each drawing its bond and naming it.
 * Lecture, lab and tutorial are told apart by the bond, never by hue.
 */

function TypePicker({ value, onChange }: { value: EntryType; onChange: (type: EntryType) => void }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const move = (index: number) => {
    const next = (index + TYPES.length) % TYPES.length;
    onChange(TYPES[next]);
    refs.current[next]?.focus();
  };

  return (
    <div>
      <span id="class-type-label" className="mb-2 block text-sm font-medium text-[var(--text)]">
        Type
      </span>
      <div role="radiogroup" aria-labelledby="class-type-label" className="-mx-[3px] flex flex-wrap gap-1">
        {TYPES.map((type, index) => {
          const checked = type === value;
          return (
            <button
              key={type}
              ref={(node) => {
                refs.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              onClick={() => onChange(type)}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                  event.preventDefault();
                  move(index + 1);
                } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                  event.preventDefault();
                  move(index - 1);
                }
              }}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border-[3px] border-transparent bg-clip-padding px-3.5 text-sm transition-[background-color,box-shadow,color,transform] duration-[var(--t-ui)] ease-[var(--ease-out)] active:scale-[0.985]",
                checked
                  ? "bg-[var(--active)] font-medium text-[var(--text)]"
                  : "text-[var(--muted)] shadow-[inset_0_0_0_1px_var(--control)] hover:text-[var(--text)] hover:shadow-[inset_0_0_0_1px_var(--control-strong)]",
              )}
            >
              <BondSwatch kind={type as BondKind} width={24} />
              {type}
            </button>
          );
        })}
      </div>
    </div>
  );
}
