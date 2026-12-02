"use client";

import { useMemo, useSyncExternalStore } from "react";
import { BondDay, bondKindOf, type BondClass, type BondDeadline } from "@/components/bond/BondLine";

/** One class row from the sample timetable, already reduced to plain values on the server. */
export interface SampleClassRow {
  id: string;
  label: string;
  room: string | null;
  start: number;
  end: number;
  type: string;
}

const IST_OFFSET = 330; // India has no daylight saving: UTC + 5:30 all year
const PHONE = "(max-width: 640px)";

/** The visitor's current time in Asia/Kolkata, in minutes since midnight. */
function istMinutes() {
  const now = new Date();
  return (now.getUTCHours() * 60 + now.getUTCMinutes() + IST_OFFSET) % 1440;
}

function subscribeClock(onChange: () => void) {
  const id = window.setInterval(onChange, 30_000);
  return () => window.clearInterval(id);
}

function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * The read-only bond-line day on the landing page: the sample Wednesday, its one deadline,
 * and the teal now-line at the visitor's time in IST. Bonds keep their tooltips on hover and
 * focus; nothing opens. On a phone the day turns vertical and is cropped to 8:00 to 17:00.
 */
export function SampleDay({ rows, deadline }: { rows: SampleClassRow[]; deadline: BondDeadline | null }) {
  // null on the server, so the first client render matches the static HTML
  const now = useSyncExternalStore<number | null>(subscribeClock, istMinutes, () => null);
  const phone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE).matches, () => false);

  const classes = useMemo<BondClass[]>(
    () => rows.map(({ type, ...row }) => ({ ...row, kind: bondKindOf(type) })),
    [rows],
  );
  const deadlines = useMemo(() => (deadline ? [deadline] : []), [deadline]);

  return (
    <BondDay
      classes={classes}
      deadlines={deadlines}
      now={now}
      startHour={8}
      endHour={phone ? 17 : 19}
      // On a phone the day is always vertical, not only once the card is under 480px
      verticalBelow={phone ? Number.POSITIVE_INFINITY : undefined}
      dayLabel="Wednesday, sample timetable"
    />
  );
}
