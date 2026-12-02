import { CalendarDays, FileText, FolderOpen, House, Users, type LucideIcon } from "lucide-react";

export type ModuleKey = "dashboard" | "papers" | "vault" | "schedule" | "people";

export interface NavItem {
  key: ModuleKey;
  name: string;
  /** Short label for the mobile tab bar */
  short: string;
  href: string;
  icon: LucideIcon;
  blurb: string;
  /** A count on a queue that needs action (accounts waiting for approval) */
  count?: number;
}

/**
 * The single source of truth for the workspace sections: sidebar, mobile tab bar,
 * command palette, dashboard and landing page all read from here.
 */
export const navItems: NavItem[] = [
  {
    key: "dashboard",
    name: "Home",
    short: "Home",
    href: "/dashboard",
    icon: House,
    blurb: "What you contributed, what you downloaded, and today's classes.",
  },
  {
    key: "papers",
    name: "Past Papers",
    short: "Papers",
    href: "/papers",
    icon: FileText,
    blurb: "Quizzes, mid-sems and end-sems, filtered by semester, course, year and type.",
  },
  {
    key: "vault",
    name: "Resource Vault",
    short: "Vault",
    href: "/vault",
    icon: FolderOpen,
    blurb: "Notes, lab manuals and references, filed by semester and course.",
  },
  {
    key: "schedule",
    name: "Class Planner",
    short: "Planner",
    href: "/schedule",
    icon: CalendarDays,
    blurb: "The week of lectures, labs and tutorials on one timetable.",
  },
  {
    key: "people",
    name: "People",
    short: "People",
    href: "/people",
    icon: Users,
    blurb: "Everyone in the department, with roll number, email and phone.",
  },
];

export function isNavItemActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

