import { flushSync } from "react-dom";
import type { ChatMessage, Profile, Room } from "@/lib/types";
import { clockTime, shortDate, timeShort, weekdayName } from "@/lib/utils";

/** A person as the circle screens draw them: a disc, a name and (in the side column) a subline. */
export type CirclePerson = Pick<Profile, "id" | "name"> &
  Partial<Pick<Profile, "avatar_url" | "roll_no" | "programme" | "batch_year">>;

/** A circle with what its panel prints: the people in it and when someone last posted. */
export interface Circle extends Room {
  members: CirclePerson[];
  lastPostAt: string | null;
}

/** A message in a circle thread. Local fields drive the optimistic send and the arrival motion. */
export type ThreadMessage = ChatMessage & {
  /** Stable React key: a sent message keeps the key of its optimistic bubble */
  _key?: string;
  /** Arrived after the first load (realtime or sent here): rises in once */
  _fresh?: boolean;
  _status?: "sending" | "failed";
};

const CODE = /\b([A-Z]{2}\d{4})\b/;

/** The course code a circle is about ("CY1020"), read from its name, subject or description. */
export function courseCodeOf(room: Pick<Room, "name" | "location" | "contact_info" | "description">) {
  for (const text of [room.name, room.location, room.contact_info, room.description]) {
    const code = text?.match(CODE)?.[1];
    if (code) return code;
  }
  return null;
}

/** The circle's short description. The create form stores it in contact_info. */
export function circleBlurb(room: Pick<Room, "contact_info" | "description">) {
  return (room.contact_info || room.description || "").trim();
}

/** Direct chats are rooms too; they are named "DM_<id>" and never appear as circles. */
export function isDirectRoom(room: Pick<Room, "id" | "name">) {
  return room.name.startsWith("DM_");
}

export function membersLabel(count: number) {
  return `${count} ${count === 1 ? "member" : "members"}`;
}

export function firstName(name?: string | null) {
  return (name || "").trim().split(/\s+/)[0] || "Someone";
}

function startOfDay(value: Date) {
  const day = new Date(value);
  day.setHours(0, 0, 0, 0);
  return day;
}

function daysAgo(date: Date) {
  return Math.round((startOfDay(new Date()).getTime() - startOfDay(date).getTime()) / 86_400_000);
}

/** A post time for a list slot: "9:54" today, then "Yesterday", a weekday, "27 Nov". */
export function postTime(iso: string) {
  const date = new Date(iso);
  return daysAgo(date) <= 0 ? clockTime(date) : timeShort(date);
}

/** The same moment inside a sentence: "at 9:53", "yesterday", "on Monday", "on 27 Nov". */
export function whenInSentence(iso: string) {
  const date = new Date(iso);
  const days = daysAgo(date);
  if (days <= 0) return `at ${clockTime(date)}`;
  if (days === 1) return "yesterday";
  if (days < 7) return `on ${weekdayName(date)}`;
  return `on ${shortDate(date)}`;
}

/** A view-transition name that keeps a circle's identity when it moves between sections. */
export function transitionName(id: string) {
  return `circle-${id.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

/**
 * Runs a state change inside a view transition, so a circle panel moves from Discover to
 * Your circles (and back) as one object. Without support, or with reduced motion, the
 * panel simply re-renders in its new place.
 */
export function withTransition(update: () => void) {
  const doc = document as Document & { startViewTransition?: (callback: () => void) => unknown };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || typeof doc.startViewTransition !== "function") {
    update();
    return;
  }
  doc.startViewTransition(() => flushSync(update));
}

/**
 * The view transition's timing, set to the one motion pair. It lives here until the shared
 * stylesheet carries a view-transition rule. The page itself does not cross-fade; only the
 * named panels and section heads move.
 */
export const TRANSITION_CSS = `
::view-transition-group(*),
::view-transition-old(*),
::view-transition-new(*) { animation-duration: var(--t-ui); animation-timing-function: var(--ease-out); }
::view-transition-old(root),
::view-transition-new(root) { animation: none; }
`;
