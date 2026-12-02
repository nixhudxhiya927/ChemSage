import {
  CalendarDays,
  FileText,
  FolderOpen,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Users,
  type LucideIcon,
} from "lucide-react";

export type ModuleKey = "dashboard" | "vault" | "archive" | "schedule" | "hub" | "groups" | "tasks";

export interface NavItem {
  key: ModuleKey;
  name: string;
  /** Short label for the mobile tab bar */
  short: string;
  href: string;
  icon: LucideIcon;
  /** CSS colour (a module pigment token) */
  color: string;
  group: "Workspace" | "Library" | "Plan" | "People";
  blurb: string;
  /** A count on a queue that needs action (unread chats, waiting approvals) */
  count?: number;
}

/**
 * Single source of truth for the workspace modules: sidebar, mobile tab bar,
 * command palette, dashboard shortcuts and the landing page all read from here.
 */
export const navItems: NavItem[] = [
  {
    key: "dashboard",
    name: "Dashboard",
    short: "Home",
    href: "/dashboard",
    icon: LayoutDashboard,
    color: "var(--mod-dashboard)",
    group: "Workspace",
    blurb: "Today's classes, the next deadline and what your batch just shared.",
  },
  {
    key: "vault",
    name: "Resource Vault",
    short: "Vault",
    href: "/vault",
    icon: FolderOpen,
    color: "var(--mod-vault)",
    group: "Library",
    blurb: "Lecture notes, lab manuals and references, filed by semester and course.",
  },
  {
    key: "archive",
    name: "Past Papers",
    short: "Papers",
    href: "/archive",
    icon: FileText,
    color: "var(--mod-archive)",
    group: "Library",
    blurb: "Quizzes, mid-sems and end-sems, searchable by course, year and faculty.",
  },
  {
    key: "schedule",
    name: "Class Planner",
    short: "Planner",
    href: "/schedule",
    icon: CalendarDays,
    color: "var(--mod-schedule)",
    group: "Plan",
    blurb: "Your week of lectures, labs and tutorials on one timetable.",
  },
  {
    key: "tasks",
    name: "Task Board",
    short: "Tasks",
    href: "/tasks",
    icon: ListChecks,
    color: "var(--mod-tasks)",
    group: "Plan",
    blurb: "Lab reports, assignments and quiz prep on a three-column board.",
  },
  {
    key: "hub",
    name: "Direct Chats",
    short: "Chats",
    href: "/hub",
    icon: MessageSquare,
    color: "var(--mod-hub)",
    group: "People",
    blurb: "One-to-one messages and the department-wide channel, with LaTeX.",
  },
  {
    key: "groups",
    name: "Study Circles",
    short: "Circles",
    href: "/groups",
    icon: Users,
    color: "var(--mod-groups)",
    group: "People",
    blurb: "Course and topic rooms for doubts, shared files and exam prep.",
  },
];

export const navGroups: Array<NavItem["group"]> = ["Workspace", "Library", "Plan", "People"];

export function isNavItemActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Module that owns a pathname, if any (e.g. "/vault/x" → vault). */
export function moduleForPath(pathname: string): NavItem | undefined {
  return navItems.find((item) => isNavItemActive(pathname, item.href));
}
