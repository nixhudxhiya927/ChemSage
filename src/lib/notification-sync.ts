/**
 * The bell and the Notifications view each keep their own list. A change made in one is
 * announced here, so the other follows at once instead of waiting for a reload.
 */
interface NotificationChange {
  /** Marked read (true) or unread again by Undo (false) */
  read?: { ids: string[]; value: boolean };
  /** Dismissed and waiting out the Undo window (true), or brought back (false) */
  hidden?: { ids: string[]; value: boolean };
  /** Deleted for good */
  removed?: string[];
}

const EVENT = "chemsage:notifications";

export function announceNotifications(change: NotificationChange) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<NotificationChange>(EVENT, { detail: change }));
}

/** Calls `listener` for every announced change; returns the function that stops it. */
export function onNotificationChange(listener: (change: NotificationChange) => void) {
  const handle = (event: Event) => listener((event as CustomEvent<NotificationChange>).detail);
  window.addEventListener(EVENT, handle);
  return () => window.removeEventListener(EVENT, handle);
}
