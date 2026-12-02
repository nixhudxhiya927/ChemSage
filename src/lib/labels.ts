/**
 * Display names in the department's words. Stored values (categories, notification types,
 * subjects) stay as the database has them; screens print these instead.
 */

/** Course code and short name on first mention: "CY1031 Physical Lab". */
export const COURSE_SHORT: Record<string, string> = {
  CY1010: "CY1010 Inorganic",
  CY1020: "CY1020 Organic",
  CY1021: "CY1021 Analytical Lab",
  CY1030: "CY1030 Thermodynamics",
  CY1031: "CY1031 Physical Lab",
  CY2010: "CY2010 Spectroscopy",
  CY2020: "CY2020 Group theory",
  MA1102: "MA1102 Calculus",
};

const CODE = /\b([A-Z]{2}\d{4})\b/;

/**
 * "CY1010 Inorganic Chemistry" or "CY1010" becomes "CY1010 Inorganic". A subject with no
 * course code ("Organic problem session") is returned as it is.
 */
export function courseShort(value?: string | null) {
  if (!value) return "";
  const code = value.match(CODE)?.[1];
  if (code && COURSE_SHORT[code]) return COURSE_SHORT[code];
  return value;
}

/** Just the part after the code: "Physical Lab" */
export function courseName(value?: string | null) {
  const short = courseShort(value);
  return short.replace(CODE, "").trim() || short;
}

/** Notification categories as the inbox names them. */
export const NOTIFICATION_LABEL: Record<string, string> = {
  Messages: "Messages",
  Resources: "Files",
  Tasks: "Tasks",
  Admin: "Admin",
  "Past Papers": "Past papers",
  "Study Circles": "Circles",
};

export function notificationLabel(type?: string | null) {
  if (!type) return "";
  return NOTIFICATION_LABEL[type] ?? type;
}

/** Vault categories in sentence case. */
export const CATEGORY_LABEL: Record<string, string> = {
  Notes: "Notes",
  "Faculty Material": "Faculty material",
  Assignments: "Assignments",
  References: "References",
  Books: "Books",
  "Lab Reports": "Lab reports",
};

export function categoryLabel(category?: string | null) {
  if (!category) return "";
  return CATEGORY_LABEL[category] ?? category;
}

/** Task statuses in the board's words. */
export const TASK_STATUS_LABEL: Record<string, string> = {
  Pending: "To do",
  "In Progress": "In progress",
  Completed: "Done",
};

/** Class types and how the bond-line day draws them. Never told apart by hue. */
export const CLASS_KIND = {
  Lecture: { label: "Lecture", bond: "single" },
  Lab: { label: "Lab", bond: "double" },
  Tutorial: { label: "Tutorial", bond: "dashed" },
} as const;
