import { ChevronDown, Download, FileText, FolderOpen, House, Mail, Phone, Search, CalendarDays, Users, Plus } from "lucide-react";
import { createDemoDatabase, type DemoRow } from "@/lib/demo/data";
import { cn } from "@/lib/utils";

/*
 * Product shots for the landing page, drawn in HTML from the demo dataset so they stay
 * crisp at any size, follow the theme and never go stale against the real screens.
 * They are pictures: hidden from assistive tech, with the surrounding copy carrying the meaning.
 */

const PDF_TINT = "bg-[#fde8e7] text-[#c5221f] dark:bg-[#3a1614] dark:text-[#ff8a80]";

function rowsFor() {
  const db = createDemoDatabase();
  const courseName = (code: unknown) => String(db.courses.find((c) => c.code === code)?.name ?? "");
  const papers = db.exam_papers
    .filter((row) => row.semester === 2)
    .sort((a, b) => Number(b.year) - Number(a.year) || String(a.course_code).localeCompare(String(b.course_code)))
    .slice(0, 5);
  return { papers, courseName, db };
}

function Pill({ children, active }: { children: React.ReactNode; active?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-3 text-xs",
        active ? "bg-[var(--active)] font-medium text-[var(--active-ink)]" : "text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)]",
      )}
    >
      {children}
    </span>
  );
}

function PaperRow({ row, course }: { row: DemoRow; course: string }) {
  return (
    <li className="flex items-center gap-3 border-t border-[var(--rule)] px-4 py-3 first:border-t-0 sm:px-5">
      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[10px] font-bold", PDF_TINT)}>PDF</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-[var(--text)]">
          {String(row.course_code)} {String(row.exam_type)} {String(row.year)}
        </span>
        <span className="block truncate text-xs text-[var(--muted)]">
          {course} · Semester {String(row.semester)}
          {row.faculty ? ` · ${String(row.faculty)}` : ""}
        </span>
      </span>
      <span className="hidden shrink-0 text-xs tabular text-[var(--muted)] sm:block">{String(row.download_count)} downloads</span>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--accent)]">
        <Download size={16} strokeWidth={2} />
      </span>
    </li>
  );
}

/** The hero shot: the Past Papers screen in a window frame. */
export function PapersWindow() {
  const { papers, courseName } = rowsFor();
  const nav = [
    { icon: House, label: "Home" },
    { icon: FileText, label: "Past Papers", active: true },
    { icon: FolderOpen, label: "Resource Vault" },
    { icon: CalendarDays, label: "Class Planner" },
    { icon: Users, label: "People" },
  ];

  return (
    <div aria-hidden="true" className="overflow-hidden rounded-[var(--radius-2xl)] border border-[var(--border)] bg-[var(--canvas)] shadow-[var(--elev-lg)]">
      {/* Title bar */}
      <div className="flex h-11 items-center gap-3 px-4">
        <span className="flex gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
          <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
          <span className="h-3 w-3 rounded-full bg-[#28c840]" />
        </span>
        <span className="mx-auto flex h-7 w-full max-w-sm items-center gap-2 rounded-full bg-[var(--hover)] px-3 text-xs text-[var(--muted)]">
          <Search size={13} />
          Search papers, notes and people
        </span>
        <span className="w-[52px]" />
      </div>

      <div className="flex">
        {/* Sidebar */}
        <div className="hidden w-48 shrink-0 px-3 pb-4 md:block">
          <span className="mb-3 flex h-10 w-24 items-center gap-2 rounded-[var(--radius-lg)] bg-[var(--ground)] px-3 text-xs font-semibold shadow-[var(--elev-md)]">
            <Plus size={16} className="text-[var(--accent)]" /> New
          </span>
          {nav.map((item) => (
            <span
              key={item.label}
              className={cn(
                "flex h-8 items-center gap-2.5 rounded-full px-3 text-xs",
                item.active ? "bg-[var(--active)] font-semibold text-[var(--active-ink)]" : "text-[var(--text)]",
              )}
            >
              <item.icon size={15} strokeWidth={item.active ? 2.1 : 1.7} />
              {item.label}
            </span>
          ))}
        </div>

        {/* Sheet */}
        <div className="min-w-0 flex-1 rounded-tl-[var(--radius-sheet)] bg-[var(--ground)] pt-5 md:mb-3 md:mr-3 md:rounded-[var(--radius-sheet)]">
          <div className="flex items-center justify-between gap-3 px-4 sm:px-5">
            <span className="font-display text-lg font-semibold tracking-[-0.015em] text-[var(--text)]">Past Papers</span>
            <span className="inline-flex h-8 items-center rounded-full bg-[var(--primary)] px-4 text-xs font-medium text-[var(--primary-ink)]">Contribute</span>
          </div>

          <div className="scrollbar-hide mt-4 flex gap-5 overflow-hidden border-b border-[var(--border)] px-4 text-xs sm:px-5">
            {["All", "Sem 1", "Sem 2", "Sem 3", "Sem 4", "Sem 5"].map((label) => (
              <span
                key={label}
                className={cn("shrink-0 pb-2.5", label === "Sem 2" ? "border-b-2 border-[var(--accent)] font-semibold text-[var(--text)]" : "text-[var(--muted)]")}
              >
                {label}
              </span>
            ))}
          </div>

          <div className="scrollbar-hide flex gap-2 overflow-hidden px-4 py-3 sm:px-5">
            <Pill>
              Course <ChevronDown size={12} />
            </Pill>
            <Pill active>
              2025 <ChevronDown size={12} />
            </Pill>
            <Pill>
              Exam type <ChevronDown size={12} />
            </Pill>
            <Pill>
              Newest first <ChevronDown size={12} />
            </Pill>
          </div>

          <ul>
            {papers.map((row) => (
              <PaperRow key={String(row.id)} row={row} course={courseName(row.course_code)} />
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** A small framed card that holds a feature illustration. */
function ShotFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--ground)] shadow-[var(--elev-md)]", className)}>
      {children}
    </div>
  );
}

/** Filters, one per question a student asks of an archive. */
export function FilterShot() {
  return (
    <ShotFrame className="p-4">
      <div className="flex h-9 items-center gap-2 rounded-full bg-[var(--hover)] px-3 text-xs text-[var(--muted)]">
        <Search size={13} /> cy1020 end sem
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Pill active>
          Semester 2 <ChevronDown size={12} />
        </Pill>
        <Pill active>
          CY1020 Organic Chemistry I <ChevronDown size={12} />
        </Pill>
        <Pill>
          Any year <ChevronDown size={12} />
        </Pill>
        <Pill active>
          End Sem <ChevronDown size={12} />
        </Pill>
      </div>
      <p className="mt-3 text-xs text-[var(--muted)]">2 papers, newest first</p>
    </ShotFrame>
  );
}

/** The Vault, filed by semester and course. */
export function VaultShot() {
  const db = createDemoDatabase();
  const bySemester = [1, 2, 3, 4].map((semester) => ({
    semester,
    courses: db.courses.filter((course) => course.semester === semester).map((course) => String(course.code)),
  }));
  return (
    <ShotFrame>
      <ul>
        {bySemester.map((group) => (
          <li key={group.semester} className="flex items-center gap-3 border-t border-[var(--rule)] px-4 py-3 first:border-t-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--pill-accent-bg)] text-[var(--pill-accent-ink)]">
              <FolderOpen size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-[var(--text)]">Semester {group.semester}</span>
              <span className="block truncate text-xs text-[var(--muted)]">{group.courses.join(", ")}</span>
            </span>
          </li>
        ))}
      </ul>
    </ShotFrame>
  );
}

/** A week of classes, coloured by nothing but their kind. */
export function PlannerShot() {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const blocks: Record<string, Array<{ top: number; height: number; label: string; lab?: boolean }>> = {
    Mon: [{ top: 0, height: 14, label: "CY1010" }, { top: 30, height: 14, label: "CY1030" }, { top: 62, height: 36, label: "Lab", lab: true }],
    Tue: [{ top: 14, height: 14, label: "CY1020" }, { top: 46, height: 14, label: "MA1102" }],
    Wed: [{ top: 0, height: 14, label: "CY1010" }, { top: 62, height: 36, label: "Lab", lab: true }],
    Thu: [{ top: 14, height: 14, label: "CY1020" }, { top: 76, height: 14, label: "CY1030" }],
    Fri: [{ top: 0, height: 14, label: "CY1010" }, { top: 36, height: 14, label: "CY1020" }],
  };
  return (
    <ShotFrame className="p-4">
      <div className="grid grid-cols-5 gap-2">
        {days.map((day) => (
          <div key={day}>
            <p className={cn("mb-2 text-center text-xs", day === "Wed" ? "font-semibold text-[var(--accent)]" : "text-[var(--muted)]")}>{day}</p>
            <div className="relative h-28 rounded-[var(--radius-sm)] bg-[var(--surface)]">
              {blocks[day].map((block) => (
                <span
                  key={`${day}-${block.top}`}
                  className={cn(
                    "absolute inset-x-1 flex items-start rounded-[6px] px-1.5 pt-0.5 text-[10px] font-medium",
                    block.lab ? "bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]" : "bg-[var(--pill-accent-bg)] text-[var(--pill-accent-ink)]",
                  )}
                  style={{ top: `${block.top}%`, height: `${block.height}%` }}
                >
                  {block.label}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </ShotFrame>
  );
}

/** A directory card: who they are and how to reach them. */
export function PeopleShot() {
  return (
    <ShotFrame className="p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--pill-neutral-bg)] text-sm font-medium text-[var(--pill-neutral-ink)]">MS</span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-[var(--text)]">Meera Subramanian</span>
          <span className="block text-xs text-[var(--muted)]">CY25B021 · BS 2025</span>
        </span>
      </div>
      <div className="mt-4 space-y-2 text-xs">
        <p className="flex items-center gap-2 text-[var(--text)]">
          <Mail size={14} className="text-[var(--muted)]" /> cy25b021@smail.iitm.ac.in
        </p>
        <p className="flex items-center gap-2 text-[var(--text)]">
          <Phone size={14} className="text-[var(--muted)]" /> +91 91234 56780
        </p>
      </div>
      <div className="mt-4 flex gap-2">
        <span className="inline-flex h-8 flex-1 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-medium text-[var(--primary-ink)]">Email</span>
        <span className="inline-flex h-8 flex-1 items-center justify-center rounded-full text-xs font-medium text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)]">Call</span>
      </div>
    </ShotFrame>
  );
}
