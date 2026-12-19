"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Plus } from "lucide-react";
import { toast } from "sonner";
import { BondLegend, BondWeek, type BondClass, type BondWeekDay } from "@/components/bond/BondLine";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorBlock, LockedScreen } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { useNewIntent } from "@/lib/intent";
import { courseShort } from "@/lib/labels";
import { createClientComponentClient } from "@/lib/supabase";
import type { ScheduleEntry } from "@/lib/types";
import { clockTime, cn, formatTime, minutesOf, shortDate } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { ActionMenu } from "./ActionMenu";
import { ClassDialog, type ClassForm } from "./ClassDialog";
import { DAYS, buildCalendar, dayOf, hhmm, inputTime, isDay, minutesNow, plannerFinding, toBond, weekTotals, type DayName } from "./model";

const supabase = createClientComponentClient();
const UNDO_MS = 5000;

const blankForm = (day: DayName, start = "09:00", end = "09:50"): ClassForm => ({
  subject: "",
  type: "Lecture",
  room_no: "",
  day_of_week: day,
  start_time: start,
  end_time: end,
});

/** The clock, ticking each 30 s so the now-line and the finding keep up. */
function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export default function ClassPlannerPage() {
  const { profile } = useAuth();
  const now = useClock();
  const [entries, setEntries] = useState<ScheduleEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [lastLoaded, setLastLoaded] = useState<Date | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [seed, setSeed] = useState<ClassForm>(() => blankForm("Monday"));
  const [editing, setEditing] = useState<ScheduleEntry | null>(null);
  const [confirmEntry, setConfirmEntry] = useState<ScheduleEntry | null>(null);

  /* ─── Load the shared batch timetable ─── */
  const loadSchedule = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("schedule")
        .select("*, user:profiles(id, name)")
        .order("start_time", { ascending: true });
      if (error) {
        setFailed(true);
      } else {
        setEntries(Array.isArray(data) ? (data as ScheduleEntry[]) : []);
        setFailed(false);
        setLastLoaded(new Date());
      }
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!profile || profile.status !== "active") return;
    void loadSchedule();
  }, [profile, loadSchedule]);

  const retry = () => {
    if (!entries.length) setLoading(true);
    setFailed(false);
    void loadSchedule();
  };

  /* ─── The week as bond-line rows ─── */
  const today = dayOf(now);
  const days = useMemo<BondWeekDay[]>(
    () =>
      DAYS.map((day, index) => ({
        key: day,
        label: day,
        date: day === today ? shortDate(now) : undefined,
        isToday: day === today,
        isWeekend: index >= 5,
        classes: entries
          .filter((entry) => entry.day_of_week === day)
          .sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time))
          .map((entry) => toBond(entry, profile?.id)),
      })),
    [entries, today, now, profile?.id],
  );
  const kinds = useMemo(() => Array.from(new Set(days.flatMap((day) => day.classes.map((c) => c.kind)))), [days]);

  /* ─── Add and edit ─── */
  const openNew = (form: ClassForm = blankForm(today)) => {
    setEditing(null);
    setSeed(form);
    setFormKey((key) => key + 1);
    setDialogOpen(true);
  };

  useNewIntent(() => openNew());

  const openEdit = (entry: ScheduleEntry) => {
    setEditing(entry);
    setSeed({
      subject: entry.subject,
      type: entry.type,
      room_no: entry.room_no,
      day_of_week: isDay(entry.day_of_week) ? entry.day_of_week : today,
      start_time: hhmm(entry.start_time),
      end_time: hhmm(entry.end_time),
    });
    setFormKey((key) => key + 1);
    setDialogOpen(true);
  };

  const onSelectClass = (bond: BondClass) => {
    const entry = entries.find((item) => item.id === bond.id);
    if (entry) openEdit(entry);
  };

  const onCreate = (day: BondWeekDay, start: number, end: number) => {
    if (!isDay(day.key)) return;
    openNew(blankForm(day.key, inputTime(start), inputTime(end)));
  };

  const saveClass = async (form: ClassForm) => {
    if (!profile) return false;
    const name = courseShort(form.subject);

    if (editing) {
      const { data, error } = await supabase.from("schedule").update(form).eq("id", editing.id).select().single();
      if (error) {
        toast.error("Couldn't save the class.", { description: error.message });
        return false;
      }
      setEntries((current) => current.map((entry) => (entry.id === editing.id ? { ...entry, ...(data as ScheduleEntry) } : entry)));
      toast(`Saved ${name}.`);
      return true;
    }

    const { data, error } = await supabase
      .from("schedule")
      .insert({ ...form, user_id: profile.id })
      .select()
      .single();
    if (error || !data) {
      toast.error("Couldn't add the class.", { description: error?.message });
      return false;
    }
    setEntries((current) => [...current, { ...(data as ScheduleEntry), user: { id: profile.id, name: profile.name } }]);
    toast(`Added ${name} on ${form.day_of_week} at ${formatTime(form.start_time)}.`);
    return true;
  };

  const askDelete = (entry: ScheduleEntry) => {
    setDialogOpen(false);
    setConfirmEntry(entry);
  };

  const deleteClass = async (entry: ScheduleEntry) => {
    setConfirmEntry(null);
    setEntries((current) => current.filter((item) => item.id !== entry.id));
    const { error } = await supabase.from("schedule").delete().eq("id", entry.id);
    if (error) {
      setEntries((current) => [...current, entry]);
      toast.error("Couldn't delete the class.", { description: error.message });
      return;
    }
    toast(`Deleted ${courseShort(entry.subject)}.`, {
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: async () => {
          if (!profile) return;
          const { subject, type, room_no, day_of_week, start_time, end_time } = entry;
          const { data, error: restoreError } = await supabase
            .from("schedule")
            .insert({ subject, type, room_no, day_of_week, start_time, end_time, user_id: profile.id })
            .select()
            .single();
          if (restoreError || !data) {
            toast.error("Couldn't restore the class.", { description: restoreError?.message });
            return;
          }
          setEntries((current) => [...current, { ...(data as ScheduleEntry), user: { id: profile.id, name: profile.name } }]);
        },
      },
    });
  };

  /* ─── Export ─── */
  const exportCalendar = () => {
    if (!entries.length) return;
    const blob = new Blob([buildCalendar(entries)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "chemsage-timetable.ics";
    link.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${entries.length} ${entries.length === 1 ? "class" : "classes"}.`);
  };

  /* ─── Render ─── */
  if (profile && profile.status !== "active") {
    return <LockedScreen title="Class planner locked" description="Only approved accounts can manage a timetable." />;
  }

  const showSkeleton = !profile || (loading && !entries.length);
  const updated = lastLoaded ? clockTime(lastLoaded) : undefined;
  const finding = showSkeleton ? (
    <span aria-hidden="true" className="skeleton inline-block h-4 w-72 max-w-full align-middle" />
  ) : failed && !entries.length ? undefined : (
    plannerFinding(entries, now)
  );

  return (
    <div>
      <PageHeader
        title="Class Planner"
        finding={finding}
        actions={
          <>
            <Button variant="secondary" className="max-sm:hidden" onClick={exportCalendar} disabled={!entries.length}>
              <Download size={16} strokeWidth={1.5} aria-hidden="true" />
              Export to calendar
            </Button>
            <Button variant="primary" onClick={() => openNew()}>
              <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
              Add class
            </Button>
            <ActionMenu
              className="sm:hidden"
              label="More planner actions"
              groups={[{ items: [{ key: "export", label: "Export to calendar", onSelect: exportCalendar, disabled: !entries.length }] }]}
            />
          </>
        }
      />

      {/* The view's one white inner card: the week drawn as bond-line rows */}
      <section aria-labelledby="planner-week-title" className="inner-card @container">
        <h2 id="planner-week-title" className="sr-only">
          Week
        </h2>
        <div className="pb-3 pt-2 @max-[640px]:px-4 @max-[640px]:pt-4">
          {showSkeleton ? (
            <WeekSkeleton />
          ) : failed && !entries.length ? (
            <div className="px-4 py-3 @max-[640px]:px-0">
              <ErrorBlock what="the timetable" lastUpdated={updated} onRetry={retry} />
            </div>
          ) : (
            <>
              {failed ? (
                <div className="px-4 pb-2 @max-[640px]:px-0">
                  <ErrorBlock what="the timetable" lastUpdated={updated} onRetry={retry} />
                </div>
              ) : null}
              {!entries.length ? (
                <div className="px-4 pb-3 @max-[640px]:px-0">
                  <EmptyState
                    title="No classes yet."
                    action={
                      <Button variant="secondary" size="sm" onClick={() => openNew()}>
                        Add class
                      </Button>
                    }
                  />
                </div>
              ) : null}
              {/* The card draws its own legend row underneath, so the week's built-in one is hidden */}
              <BondWeek days={days} now={minutesNow(now)} onSelectClass={onSelectClass} onCreate={onCreate} className="[&_ul]:hidden" />
            </>
          )}
        </div>
      </section>

      {/* Legend row under the card: the three bonds and the week totals */}
      <div className="mt-3 flex min-h-5 flex-wrap items-center gap-x-6 gap-y-1 px-1 text-xs text-[var(--muted)]">
        {showSkeleton ? (
          <span aria-hidden="true" className="skeleton block h-3 w-80 max-w-full" />
        ) : entries.length ? (
          <>
            <BondLegend kinds={kinds} />
            <p className="tabular">{weekTotals(entries)}</p>
          </>
        ) : null}
      </div>

      <ClassDialog
        open={dialogOpen}
        formKey={formKey}
        seed={seed}
        editing={editing}
        entries={entries}
        viewerId={profile?.id}
        onClose={() => setDialogOpen(false)}
        onSave={saveClass}
        onDelete={askDelete}
      />

      <ConfirmDialog
        open={confirmEntry != null}
        onClose={() => setConfirmEntry(null)}
        onConfirm={() => confirmEntry && void deleteClass(confirmEntry)}
        title={confirmEntry ? `Delete ${courseShort(confirmEntry.subject)} on ${confirmEntry.day_of_week}?` : "Delete class?"}
        description="It leaves the shared timetable for everyone in the batch. You can undo for 5 seconds."
        confirmLabel="Delete class"
      />
    </div>
  );
}

/* ═══ Loading: the week at its real pitch ═══════════════════════════════════ */

const SKELETON_BARS: Array<Array<[number, number]>> = [
  [[4, 12], [27, 12], [55, 26]],
  [[18, 12], [45, 12]],
  [[4, 12], [55, 26]],
  [[18, 12], [64, 12]],
  [[4, 12], [36, 12]],
  [[4, 12], [23, 15]],
  [[82, 14]],
];

function WeekSkeleton() {
  return (
    <div role="status" aria-label="Loading timetable">
      {/* Rows: the day column and flat bars where the bonds will sit */}
      <div aria-hidden="true" className="@max-[640px]:hidden">
        <div className="h-6" />
        {DAYS.map((day, index) => (
          <div key={day} className={cn("flex h-[var(--row-height)] border-t border-[var(--rule)]", index >= 5 && "bg-[var(--surface)]")}>
            <div className="flex w-[120px] shrink-0 flex-col justify-center gap-1.5 pl-4 pr-2">
              <span className="skeleton block h-3.5 w-20" />
              <span className="skeleton block h-3 w-14" />
            </div>
            <div className="relative min-w-0 flex-1">
              {SKELETON_BARS[index].map(([left, width]) => (
                <span key={left} className="skeleton absolute top-[37px] block h-1" style={{ left: `${left}%`, width: `${width}%` }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      {/* Phone: the day picker and one vertical day */}
      <div aria-hidden="true" className="@min-[640px]:hidden">
        <div className="mb-3 flex gap-1 overflow-hidden">
          {DAYS.map((day) => (
            <span key={day} className="skeleton block h-8 w-12 shrink-0 rounded-[var(--radius-control)]" />
          ))}
        </div>
        <div className="space-y-6 pl-12">
          {[0, 1, 2].map((n) => (
            <div key={n} className="space-y-2">
              <span className="skeleton block h-4 w-40" />
              <span className="skeleton block h-3 w-28" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
