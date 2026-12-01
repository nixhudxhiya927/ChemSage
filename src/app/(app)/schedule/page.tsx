"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarDays, Clock, Download, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState, InlineAlert, LockedScreen, Skeleton } from "@/components/ui/Feedback";
import { Input, Label, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { createClientComponentClient } from "@/lib/supabase";
import type { ScheduleEntry } from "@/lib/types";
import { cn, formatTime, minutesOf } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEKDAY_INDEX = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const supabase = createClientComponentClient();

type EntryType = ScheduleEntry["type"];
type FormState = Pick<ScheduleEntry, "subject" | "type" | "room_no" | "day_of_week" | "start_time" | "end_time">;

const TYPE_STYLE: Record<EntryType, { color: string; label: string }> = {
  Lecture: { color: "var(--mod-schedule)", label: "Lecture" },
  Lab: { color: "var(--mod-archive)", label: "Lab" },
  Tutorial: { color: "var(--mod-tasks)", label: "Tutorial" },
};

const todayName = () => WEEKDAY_INDEX[new Date().getDay()];
const emptyForm = (day = "Monday"): FormState => ({ subject: "", type: "Lecture", room_no: "", day_of_week: day, start_time: "09:00", end_time: "09:50" });
const hhmm = (value: string) => value.slice(0, 5);

/** Weekly-repeating calendar file for the timetable, importable into Google Calendar, Outlook or iOS. */
function buildCalendar(entries: ScheduleEntry[]) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const today = new Date();
  const stamp = `${today.getUTCFullYear()}${pad(today.getUTCMonth() + 1)}${pad(today.getUTCDate())}T000000Z`;
  const escape = (text: string) => text.replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");

  const events = entries.map((entry) => {
    // First occurrence on or after today
    const offset = (WEEKDAY_INDEX.indexOf(entry.day_of_week) - today.getDay() + 7) % 7;
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
    const time = (value: string) => value.replace(":", "").slice(0, 4) + "00";
    return [
      "BEGIN:VEVENT",
      `UID:${entry.id}@chemsage`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${day}T${time(entry.start_time)}`,
      `DTEND:${day}T${time(entry.end_time)}`,
      "RRULE:FREQ=WEEKLY",
      `SUMMARY:${escape(`${entry.subject} (${entry.type})`)}`,
      `LOCATION:${escape(entry.room_no)}`,
      "END:VEVENT",
    ].join("\r\n");
  });

  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ChemSAGE//Class Planner//EN", "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR"].join("\r\n");
}

export default function ClassPlannerPage() {
  const { profile } = useAuth();
  const [entries, setEntries] = useState<ScheduleEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState(todayName);
  const [editing, setEditing] = useState<ScheduleEntry | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile || profile.status !== "active") return;

    const loadSchedule = async () => {
      const { data, error: loadError } = await supabase
        .from("schedule")
        .select("*, user:profiles(id, name)")
        .order("start_time", { ascending: true });
      if (loadError) setError(loadError.message);
      setEntries(Array.isArray(data) ? (data as ScheduleEntry[]) : []);
      setLoading(false);
    };

    void loadSchedule();
  }, [profile]);

  const byDay = useMemo(() => {
    const groups: Record<string, ScheduleEntry[]> = Object.fromEntries(DAYS.map((day) => [day, []]));
    for (const entry of entries) groups[entry.day_of_week]?.push(entry);
    for (const day of DAYS) groups[day].sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time));
    return groups;
  }, [entries]);

  const weeklyMinutes = useMemo(() => entries.reduce((total, e) => total + Math.max(0, minutesOf(e.end_time) - minutesOf(e.start_time)), 0), [entries]);
  const today = todayName();

  // Show weekend columns only when something is scheduled on them
  const visibleDays = DAYS.filter((day, index) => index < 5 || byDay[day].length > 0);

  /** Classes on the form's day whose times overlap the form's times. */
  const clashes = useMemo(() => {
    const start = minutesOf(form.start_time);
    const end = minutesOf(form.end_time);
    return (byDay[form.day_of_week] ?? []).filter(
      (entry) => entry.id !== editing?.id && minutesOf(entry.start_time) < end && minutesOf(entry.end_time) > start,
    );
  }, [byDay, form, editing]);

  const timesInvalid = minutesOf(form.end_time) <= minutesOf(form.start_time);

  const openNew = (day = selectedDay) => {
    setEditing(null);
    setForm(emptyForm(day));
    setFormOpen(true);
  };

  const openEdit = (entry: ScheduleEntry) => {
    setEditing(entry);
    setForm({
      subject: entry.subject,
      type: entry.type,
      room_no: entry.room_no,
      day_of_week: entry.day_of_week,
      start_time: hhmm(entry.start_time),
      end_time: hhmm(entry.end_time),
    });
    setFormOpen(true);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile || timesInvalid) return;
    setSaving(true);

    const payload = { ...form, subject: form.subject.trim(), room_no: form.room_no.trim() };

    if (editing) {
      const { data, error: updateError } = await supabase.from("schedule").update(payload).eq("id", editing.id).select().single();
      if (updateError) toast.error("Couldn't save the class", { description: updateError.message });
      else {
        setEntries((current) => current.map((entry) => (entry.id === editing.id ? { ...entry, ...(data as ScheduleEntry) } : entry)));
        toast.success("Class updated");
        setFormOpen(false);
      }
    } else {
      const { data, error: insertError } = await supabase.from("schedule").insert({ ...payload, user_id: profile.id }).select().single();
      if (insertError) toast.error("Couldn't add the class", { description: insertError.message });
      else {
        setEntries((current) => [...current, { ...(data as ScheduleEntry), user: { id: profile.id, name: profile.name } }]);
        setSelectedDay(payload.day_of_week);
        toast.success("Class added", { description: `${payload.subject}, ${payload.day_of_week} at ${formatTime(payload.start_time)}` });
        setFormOpen(false);
      }
    }
    setSaving(false);
  };

  const handleDelete = async (entry: ScheduleEntry) => {
    setEntries((current) => current.filter((item) => item.id !== entry.id));
    setFormOpen(false);
    const { error: deleteError } = await supabase.from("schedule").delete().eq("id", entry.id);
    if (deleteError) {
      setEntries((current) => [...current, entry]);
      toast.error("Couldn't remove the class", { description: deleteError.message });
      return;
    }
    toast("Class removed", {
      description: entry.subject,
      action: {
        label: "Undo",
        onClick: async () => {
          if (!profile) return;
          const { subject, type, room_no, day_of_week, start_time, end_time } = entry;
          const { data } = await supabase
            .from("schedule")
            .insert({ subject, type, room_no, day_of_week, start_time, end_time, user_id: profile.id })
            .select()
            .single();
          if (data) setEntries((current) => [...current, data as ScheduleEntry]);
        },
      },
    });
  };

  const exportCalendar = () => {
    const blob = new Blob([buildCalendar(entries)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "chemsage-timetable.ics";
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Timetable exported", { description: "Open the .ics file to add every class to your calendar." });
  };

  if (!profile) return <PlannerSkeleton />;
  if (profile.status !== "active") return <LockedScreen title="Class planner locked" description="Only approved accounts can manage a timetable." />;

  return (
    <div>
      <PageHeader
        title="Class Planner"
        description="The batch timetable of lectures, labs and tutorials, kept up to date by everyone. Click a class to edit it."
        action={
          <>
            <Button variant="secondary" onClick={exportCalendar} disabled={!entries.length}>
              <Download size={16} /> Export to calendar
            </Button>
            <Button onClick={() => openNew()}>
              <Plus size={16} /> Add class
            </Button>
          </>
        }
      />

      <InlineAlert message={error} className="mb-5" />

      {loading ? (
        <PlannerSkeleton />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Your timetable is empty"
          description="Add your lectures, labs and tutorials once, and the dashboard will tell you where to be each day."
          action={
            <Button onClick={() => openNew("Monday")}>
              <Plus size={16} /> Add your first class
            </Button>
          }
        />
      ) : (
        <>
          {/* Week summary */}
          <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.8125rem] text-[var(--fg-muted)]">
            <span>
              <strong className="tabular text-[var(--fg-default)]">{entries.length}</strong> classes a week
            </span>
            <span>
              <strong className="tabular text-[var(--fg-default)]">{Math.round((weeklyMinutes / 60) * 10) / 10}</strong> hours of contact time
            </span>
            <span className="ml-auto hidden items-center gap-4 sm:flex">
              {(Object.keys(TYPE_STYLE) as EntryType[]).map((type) => (
                <span key={type} className="flex items-center gap-1.5 text-xs">
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px]" style={{ background: TYPE_STYLE[type].color }} />
                  {TYPE_STYLE[type].label}
                </span>
              ))}
            </span>
          </div>

          {/* Phone: one day at a time */}
          <div className="lg:hidden">
            <div role="tablist" aria-label="Day" className="scrollbar-hide -mx-[var(--page-pad)] mb-4 flex gap-1.5 overflow-x-auto px-[var(--page-pad)]">
              {DAYS.map((day) => {
                const selected = day === selectedDay;
                return (
                  <button
                    key={day}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSelectedDay(day)}
                    className={cn(
                      "flex min-w-[3.25rem] shrink-0 flex-col items-center rounded-[var(--radius-md)] border px-2 py-2 transition-colors",
                      selected ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]" : "border-[var(--border-default)] bg-[var(--bg-raised)] text-[var(--fg-muted)]",
                    )}
                  >
                    <span className="text-xs font-semibold">{day.slice(0, 3)}</span>
                    <span className={cn("tabular mt-0.5 text-[0.6875rem]", selected ? "opacity-80" : "text-[var(--fg-faint)]")}>
                      {byDay[day].length || "–"}
                    </span>
                    {day === today ? <span aria-label="Today" className={cn("mt-1 h-1 w-1 rounded-full", selected ? "bg-[var(--accent-fg)]" : "bg-[var(--accent)]")} /> : <span className="mt-1 h-1" />}
                  </button>
                );
              })}
            </div>
            <DayList day={selectedDay} entries={byDay[selectedDay]} isToday={selectedDay === today} onEdit={openEdit} onAdd={() => openNew(selectedDay)} />
          </div>

          {/* Desktop: the whole week */}
          <div
            className="hidden overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-raised)] shadow-[var(--elev-sm)] lg:grid"
            style={{ gridTemplateColumns: `repeat(${visibleDays.length}, minmax(0, 1fr))` }}
          >
            {visibleDays.map((day) => {
              const isToday = day === today;
              return (
                <section key={day} aria-label={day} className={cn("flex min-h-[26rem] flex-col border-r border-[var(--border-subtle)] last:border-r-0", isToday && "bg-[var(--accent-muted)]")}>
                  <header className={cn("flex items-center justify-between border-b px-3 py-2.5", isToday ? "border-[var(--accent)]" : "border-[var(--border-default)]")}>
                    <span className={cn("text-[0.8125rem] font-semibold", isToday ? "text-[var(--accent)]" : "text-[var(--fg-default)]")}>
                      {day.slice(0, 3)}
                      {isToday ? <span className="text-overline ml-2 text-[0.5625rem]">Today</span> : null}
                    </span>
                    <button
                      type="button"
                      onClick={() => openNew(day)}
                      aria-label={`Add a class on ${day}`}
                      className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--fg-faint)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]"
                    >
                      <Plus size={14} />
                    </button>
                  </header>
                  <div className="flex flex-1 flex-col gap-2 p-2">
                    {byDay[day].length === 0 ? (
                      <p className="mt-6 text-center text-xs text-[var(--fg-faint)]">Free</p>
                    ) : (
                      byDay[day].map((entry) => <ClassBlock key={entry.id} entry={entry} onEdit={openEdit} />)
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      {/* Add / edit */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? "Edit class" : "Add a class"} sheet maxWidth="md">
        <form className="space-y-4" onSubmit={handleSave}>
          <div>
            <Label htmlFor="class-subject">Course</Label>
            <Input id="class-subject" value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} placeholder="e.g. CY1020 Organic Chemistry" required maxLength={120} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="class-type">Type</Label>
              <Select id="class-type" value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as EntryType }))}>
                <option>Lecture</option>
                <option>Lab</option>
                <option>Tutorial</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="class-room">Room</Label>
              <Input id="class-room" value={form.room_no} onChange={(e) => setForm((f) => ({ ...f, room_no: e.target.value }))} placeholder="e.g. CRC 101" required maxLength={60} />
            </div>
          </div>

          <div>
            <Label>Day</Label>
            <div role="radiogroup" aria-label="Day" className="grid grid-cols-7 gap-1">
              {DAYS.map((day) => (
                <button
                  key={day}
                  type="button"
                  role="radio"
                  aria-checked={form.day_of_week === day}
                  aria-label={day}
                  onClick={() => setForm((f) => ({ ...f, day_of_week: day }))}
                  className={cn(
                    "rounded-[var(--radius-md)] border py-2 text-xs font-semibold transition-colors",
                    form.day_of_week === day
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "border-[var(--border-default)] text-[var(--fg-muted)] hover:border-[var(--border-strong)] hover:text-[var(--fg-default)]",
                  )}
                >
                  {day.slice(0, 2)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="class-start">Starts</Label>
              <Input id="class-start" type="time" value={form.start_time} onChange={(e) => setForm((f) => ({ ...f, start_time: e.target.value }))} required />
            </div>
            <div>
              <Label htmlFor="class-end">Ends</Label>
              <Input id="class-end" type="time" value={form.end_time} onChange={(e) => setForm((f) => ({ ...f, end_time: e.target.value }))} required error={timesInvalid} />
            </div>
          </div>

          {editing?.user && editing.user.id !== profile.id ? (
            <p className="text-xs text-[var(--fg-muted)]">Added by <span className="font-semibold text-[var(--fg-default)]">{editing.user.name}</span>. Changes are visible to everyone.</p>
          ) : null}

          {timesInvalid ? <InlineAlert message="The class has to end after it starts." /> : null}
          {!timesInvalid && clashes.length > 0 ? (
            <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--warning-border)] bg-[var(--warning-muted)] px-3.5 py-2.5 text-[0.8125rem] font-medium text-[var(--warning)]">
              <AlertTriangle size={16} className="mt-px shrink-0" />
              <span>
                Clashes with {clashes.map((c) => `${c.subject} (${formatTime(c.start_time)})`).join(", ")}. You can still save it.
              </span>
            </div>
          ) : null}

          <div className="flex gap-2 pt-1">
            {editing ? (
              <Button variant="danger-ghost" onClick={() => handleDelete(editing)} className="mr-auto">
                <Trash2 size={15} /> Remove
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => setFormOpen(false)} className={editing ? "" : "flex-1"}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={timesInvalid || !form.subject.trim() || !form.room_no.trim()} className={editing ? "" : "flex-1"}>
              {editing ? "Save changes" : "Add class"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ─── Pieces ─────────────────────────────────────────────────────────────── */

function ClassBlock({ entry, onEdit }: { entry: ScheduleEntry; onEdit: (entry: ScheduleEntry) => void }) {
  const style = TYPE_STYLE[entry.type] ?? TYPE_STYLE.Lecture;
  return (
    <button
      type="button"
      onClick={() => onEdit(entry)}
      className="group relative w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-raised)] py-2 pl-3.5 pr-2.5 text-left shadow-[var(--elev-sm)] transition-[border-color,box-shadow] hover:border-[var(--border-strong)] hover:shadow-[var(--elev-md)]"
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1" style={{ background: style.color }} />
      <p className="text-mono text-[0.6875rem] font-medium text-[var(--fg-muted)]">
        {formatTime(entry.start_time)} – {formatTime(entry.end_time)}
      </p>
      <p className="mt-1 text-[0.8125rem] font-semibold leading-snug text-[var(--fg-default)]">{entry.subject}</p>
      <p className="mt-1 flex items-center gap-1 truncate text-[0.6875rem] text-[var(--fg-muted)]">
        <MapPin size={11} className="shrink-0" />
        <span className="truncate">{entry.room_no}</span>
      </p>
      <Pencil size={12} className="absolute right-2 top-2 text-[var(--fg-faint)] opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  );
}

function DayList({ day, entries, isToday, onEdit, onAdd }: { day: string; entries: ScheduleEntry[]; isToday: boolean; onEdit: (e: ScheduleEntry) => void; onAdd: () => void }) {
  return (
    <section aria-label={day}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-h2">
          {day}
          {isToday ? <span className="text-overline ml-2 text-[var(--accent)]">Today</span> : null}
        </h2>
        <Button variant="ghost" size="sm" onClick={onAdd}>
          <Plus size={14} /> Add
        </Button>
      </div>
      {entries.length === 0 ? (
        <p className="rounded-[var(--radius-lg)] border border-dashed border-[var(--border-strong)] px-4 py-10 text-center text-[0.8125rem] text-[var(--fg-muted)]">No classes on {day}.</p>
      ) : (
        <ol className="space-y-2">
          {entries.map((entry) => (
            <li key={entry.id} className="flex gap-3">
              <span className="text-mono w-[4.5rem] shrink-0 pt-2.5 text-right text-[0.6875rem] text-[var(--fg-muted)]">
                <Clock size={11} className="mr-1 inline" />
                {formatTime(entry.start_time)}
              </span>
              <div className="min-w-0 flex-1">
                <ClassBlock entry={entry} onEdit={onEdit} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function PlannerSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-5" role="status" aria-label="Loading timetable">
      {[0, 1, 2, 3, 4].map((n) => (
        <div key={n} className="space-y-2">
          <Skeleton className="h-8" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ))}
    </div>
  );
}
