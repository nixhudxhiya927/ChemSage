import { notificationKind, notificationTitle, type NotificationRowData } from "@/components/notifications/NotificationPortal";
import { timeAgo } from "@/lib/utils";

/* ═══ Time groups ════════════════════════════════════════════════════════════ */

export const GROUPS = ["Today", "Yesterday", "Earlier this week", "Older"] as const;
export type GroupLabel = (typeof GROUPS)[number];

function startOfDay(value: Date) {
  const day = new Date(value);
  day.setHours(0, 0, 0, 0);
  return day;
}

/** Calendar days back from today: 0 Today, 1 Yesterday, 2 to 6 Earlier this week, then Older. */
export function groupOf(iso: string, now: Date): GroupLabel {
  const days = Math.round((startOfDay(now).getTime() - startOfDay(new Date(iso)).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days <= 6) return "Earlier this week";
  return "Older";
}

/** Rows in time groups, newest first, with empty groups left out. */
export function groupRows(rows: NotificationRowData[], now: Date) {
  const map = new Map<GroupLabel, NotificationRowData[]>();
  for (const row of rows) {
    const label = groupOf(row.created_at, now);
    map.set(label, [...(map.get(label) ?? []), row]);
  }
  return GROUPS.filter((label) => map.has(label)).map((label) => ({ label, rows: map.get(label)! }));
}

/* ═══ The finding under the h1 ═══════════════════════════════════════════════
 * One sentence of 12 words or fewer, computed from the rows:
 * "3 unread; Meera asked: CRC reading room at 6?"
 */

const MAX_WORDS = 12;
/** Words a long message can be cut before, so the shortened clause still reads whole. */
const CUT_BEFORE = new Set(["for", "to", "with", "in", "on", "about", "of", "and", "from", "by", "after", "before", "because", "so", "but", "or", "than"]);

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);

/** "Yesterday" and "Just now" sit mid-sentence in lower case; weekdays and dates keep theirs. */
function inSentence(relative: string) {
  return relative === "Yesterday" || relative === "Just now" ? relative.toLowerCase() : relative;
}

/** Fits `text` into `budget` words, cutting before a joining word; null when it can't be cut cleanly. */
function fit(text: string, budget: number) {
  const list = words(text);
  if (list.length <= budget) return list.join(" ");
  for (let i = Math.min(budget, list.length - 1); i >= 3; i -= 1) {
    if (CUT_BEFORE.has(list[i].toLowerCase().replace(/[^a-z]/g, ""))) return list.slice(0, i).join(" ");
  }
  return null;
}

/** Ends the sentence once: keeps a question mark, turns an exclamation into a full stop. */
function close(sentence: string, question: boolean) {
  const bare = sentence.replace(/[\s.,;:!?]+$/, "");
  return `${bare}${question ? "?" : "."}`;
}

export function notificationFinding(rows: NotificationRowData[]) {
  if (!rows.length) return "Nothing yet; messages, uploads and deadlines arrive here.";
  const unread = rows.filter((row) => !row.is_read);
  if (!unread.length) return `All ${rows.length} read; the newest arrived ${inSentence(timeAgo(rows[0].created_at))}.`;

  const newest = unread[0];
  const lead = `${unread.length} unread;`;
  const message = (newest.message ?? "").trim();

  // A direct message reads "Name Surname: text"
  const direct = notificationKind(newest.type) === "Messages" ? message.match(/^([^:]{2,60}):\s+(.+)$/) : null;
  if (direct) {
    const first = direct[1].trim().split(/\s+/)[0];
    const text = direct[2].trim();
    const question = text.endsWith("?");
    const prefix = `${lead} ${first} ${question ? "asked:" : "wrote:"}`;
    const gist = fit(text, MAX_WORDS - words(prefix).length);
    if (gist) return close(`${prefix} ${gist}`, question);
  } else if (message) {
    const gist = fit(message, MAX_WORDS - words(lead).length);
    if (gist) return close(`${lead} ${gist}`, message.endsWith("?"));
  }
  return `${lead} the newest is ${notificationTitle(newest).toLowerCase()}, ${inSentence(timeAgo(newest.created_at))}.`;
}
