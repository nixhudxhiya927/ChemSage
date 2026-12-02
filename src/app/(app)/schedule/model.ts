/**
 * The Class Planner's helpers: the week's days, the class to bond mapping, the finding under
 * the h1, the week totals and the weekly-repeating calendar file.
 */

import { bondKindOf, type BondClass } from "@/components/bond/BondLine";
import type { ScheduleEntry } from "@/lib/types";
import { courseShort } from "@/lib/labels";
import { formatDuration, formatTime, minutesOf } from "@/lib/utils";

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export type DayName = (typeof DAYS)[number];
const WEEKDAY_INDEX = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const isDay = (value: string): value is DayName => (DAYS as readonly string[]).includes(value);
export const dayOf = (date: Date) => WEEKDAY_INDEX[date.getDay()] as DayName;
export const minutesNow = (date: Date) => date.getHours() * 60 + date.getMinutes();

/** Minutes since midnight as an input[type=time] value: 540 becomes "09:00". */
export function inputTime(total: number) {
  const clamped = Math.min(Math.max(Math.round(total), 0), 23 * 60 + 59);
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

export const hhmm = (value: string) => value.slice(0, 5);

const firstName = (name?: string | null) => (name ? name.split(" ")[0] : "");

/** A stored class as a bond on the week. A classmate's entry names who added it. */
export function toBond(entry: ScheduleEntry, viewerId?: string): BondClass {
  const addedBy = entry.user_id && viewerId && entry.user_id !== viewerId && entry.user?.name ? `Added by ${firstName(entry.user.name)}` : undefined;
  return {
    id: entry.id,
    label: courseShort(entry.subject),
    room: entry.room_no || null,
    start: minutesOf(entry.start_time),
    end: minutesOf(entry.end_time),
    kind: bondKindOf(entry.type),
    note: addedBy,
  };
}

/** "CY1031 Physical Lab in Lab D, 14:00 to 16:50" */
export function describeEntry(entry: ScheduleEntry) {
  const room = entry.room_no ? ` in ${entry.room_no}` : "";
  return `${courseShort(entry.subject)}${room}, ${formatTime(entry.start_time)} to ${formatTime(entry.end_time)}`;
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/**
 * The one finding under the h1, 12 words or fewer:
 * "Now: CY1031 Physical Lab in Lab D until 16:50." while a class runs,
 * "Next: CY1031 Physical Lab in Lab D at 14:00." later today,
 * "Next: CY1020 Organic in CRC 101 on Thursday at 10:00." on another day.
 */
export function plannerFinding(entries: ScheduleEntry[], now: Date) {
  if (!entries.length) return "No classes on the timetable yet.";
  const today = dayOf(now);
  const nowMin = minutesNow(now);
  const todayIndex = DAYS.indexOf(today);
  const fit = (text: string, short: string) => (words(text) <= 12 ? text : short);
  const room = (entry: ScheduleEntry) => (entry.room_no ? ` in ${entry.room_no}` : "");

  const onDay = (day: string) =>
    entries.filter((entry) => entry.day_of_week === day).sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time));

  const todays = onDay(today);
  const running = todays.find((entry) => minutesOf(entry.start_time) <= nowMin && minutesOf(entry.end_time) > nowMin);
  if (running) {
    const name = courseShort(running.subject);
    const until = formatTime(running.end_time);
    return fit(`Now: ${name}${room(running)} until ${until}.`, `Now: ${name} until ${until}.`);
  }
  const later = todays.find((entry) => minutesOf(entry.start_time) > nowMin);
  if (later) {
    const name = courseShort(later.subject);
    const at = formatTime(later.start_time);
    return fit(`Next: ${name}${room(later)} at ${at}.`, `Next: ${name} at ${at}.`);
  }
  for (let offset = 1; offset <= 7; offset += 1) {
    const day = DAYS[(todayIndex + offset) % 7];
    const first = onDay(day)[0];
    if (!first) continue;
    const name = courseShort(first.subject);
    const at = formatTime(first.start_time);
    const when = offset === 1 ? "tomorrow" : offset === 7 ? `next ${day}` : `on ${day}`;
    return fit(`Next: ${name}${room(first)} ${when} at ${at}.`, `Next: ${name} ${when} at ${at}.`);
  }
  return "No more classes this week.";
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** "14 classes, 17 h a week: 7 lectures, 2 labs, 5 tutorials" */
export function weekTotals(entries: ScheduleEntry[]) {
  const minutes = entries.reduce((total, entry) => total + Math.max(0, minutesOf(entry.end_time) - minutesOf(entry.start_time)), 0);
  const count = (type: ScheduleEntry["type"]) => entries.filter((entry) => entry.type === type).length;
  return `${plural(entries.length, "class", "classes")}, ${formatDuration(minutes)} a week: ${plural(count("Lecture"), "lecture")}, ${plural(count("Lab"), "lab")}, ${plural(count("Tutorial"), "tutorial")}`;
}

/** Weekly-repeating calendar file for the timetable, importable into Google Calendar, Outlook or iOS. */
export function buildCalendar(entries: ScheduleEntry[]) {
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
