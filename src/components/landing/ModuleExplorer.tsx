"use client";

import { useState } from "react";
import { Check, Download, FileText, MapPin, Star, Users } from "lucide-react";
import { navItems, type ModuleKey } from "@/components/navItems";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/lib/utils";

/**
 * Landing-page tour of the workspace. Pick a module on the left; the panel on
 * the right shows a still of it, tinted with that module's pigment.
 * The content is illustrative, not live data.
 */
export function ModuleExplorer() {
  const [active, setActive] = useState<ModuleKey>("vault");
  const current = navItems.find((item) => item.key === active)!;

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = navItems[(index + delta + navItems.length) % navItems.length];
    setActive(next.key);
    document.getElementById(`module-tab-${next.key}`)?.focus();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[17rem_1fr] lg:gap-6">
      <div
        role="tablist"
        aria-label="Workspace modules"
        aria-orientation="vertical"
        className="scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:gap-1.5 lg:overflow-visible lg:px-0 lg:pb-0"
      >
        {navItems.map((item, index) => {
          const selected = item.key === active;
          return (
            <button
              key={item.key}
              id={`module-tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="module-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(item.key)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "relative flex shrink-0 items-center gap-3 overflow-hidden rounded-[var(--radius-md)] border py-2.5 pl-4 pr-4 text-left text-sm font-semibold transition-[background-color,border-color,box-shadow,color]",
                selected
                  ? "border-[var(--border-strong)] bg-[var(--bg-raised)] text-[var(--fg-default)] shadow-[var(--elev-sm)]"
                  : "border-[var(--border-default)] bg-transparent text-[var(--fg-muted)] hover:border-[var(--border-strong)] hover:text-[var(--fg-default)]",
              )}
            >
              <span aria-hidden="true" className={cn("absolute inset-y-0 left-0 transition-[width]", selected ? "w-1.5" : "w-[3px]")} style={{ background: item.color }} />
              <item.icon size={17} className="shrink-0" style={{ color: item.color }} />
              <span className="whitespace-nowrap">{item.name}</span>
            </button>
          );
        })}
      </div>

      <div
        id="module-panel"
        role="tabpanel"
        aria-labelledby={`module-tab-${active}`}
        className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-raised)] shadow-[var(--elev-md)]"
      >
        <span aria-hidden="true" className="block h-1.5 transition-colors duration-300" style={{ background: current.color }} />
        <div className="grid gap-6 p-5 sm:p-7 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:gap-8">
          <div>
            <p className="text-overline mb-3 flex items-center gap-2" style={{ color: current.color }}>
              <current.icon size={13} />
              {current.group}
            </p>
            <h3 className="font-display text-[1.75rem] font-bold leading-tight">{current.name}</h3>
            <p className="mt-3 text-[0.9375rem] leading-relaxed text-[var(--fg-muted)]">{current.blurb}</p>
            <ul className="mt-5 space-y-2 text-sm text-[var(--fg-muted)]">
              {POINTS[active].map((point) => (
                <li key={point} className="flex items-start gap-2.5">
                  <Check size={15} className="mt-0.5 shrink-0" style={{ color: current.color }} />
                  {point}
                </li>
              ))}
            </ul>
          </div>

          <div key={active} className="min-w-0 animate-fade-in rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-base)] p-3 sm:p-4">
            {PREVIEWS[active](current.color)}
          </div>
        </div>
      </div>
    </div>
  );
}

const POINTS: Record<ModuleKey, string[]> = {
  dashboard: ["Today's classes in order", "The next deadline, front and centre", "Latest uploads and circle chatter"],
  vault: ["Folders by semester and course", "Versions, comments and stars on every file", "Search by title, subject or course code"],
  archive: ["Quiz, mid-sem, end-sem and lab exams", "Filter by course, year and faculty", "Download counts show what the batch trusts"],
  schedule: ["A seven-day grid, today highlighted", "Lectures, labs and tutorials colour-coded", "Deadlines from the task board alongside"],
  tasks: ["Pending → In progress → Completed", "Priority and due date on every card", "Starter templates for study and lab weeks"],
  hub: ["Direct messages and a department channel", "Write maths in LaTeX, send images", "See which classes and circles you share"],
  groups: ["Create a circle for any course or topic", "Shared files and pinned posts", "Join with one click, leave any time"],
};

/* ─── Preview stills ─────────────────────────────────────────────────────── */

const row = "flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-raised)] px-3 py-2.5";
const mono = "text-mono text-[0.6875rem] text-[var(--fg-faint)]";

function Chip({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <span
      className="shrink-0 rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[0.6875rem] font-semibold"
      style={{ color, background: `color-mix(in oklab, ${color} 13%, transparent)` }}
    >
      {children}
    </span>
  );
}

const PREVIEWS: Record<ModuleKey, (color: string) => React.ReactNode> = {
  dashboard: (color) => (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        {[
          ["Classes today", "3"],
          ["Open tasks", "4"],
          ["New files", "5"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-raised)] p-3">
            <p className="font-display text-2xl font-semibold leading-none">{value}</p>
            <p className="mt-1.5 text-[0.6875rem] text-[var(--fg-faint)]">{label}</p>
          </div>
        ))}
      </div>
      <div className={row}>
        <span aria-hidden="true" className="h-8 w-1 rounded-full" style={{ background: "var(--mod-schedule)" }} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.8125rem] font-semibold">CY1020 Organic Chemistry</p>
          <p className={mono}>10:00 · CRC 101 · Lecture</p>
        </div>
        <Chip color={color}>Next</Chip>
      </div>
      <div className={row}>
        <span aria-hidden="true" className="h-8 w-1 rounded-full" style={{ background: "var(--mod-tasks)" }} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.8125rem] font-semibold">CY1021 lab report</p>
          <p className={mono}>Due tomorrow · High</p>
        </div>
      </div>
    </div>
  ),

  vault: (color) => (
    <div className="space-y-2">
      {[
        ["Aldol condensation — mechanism notes", "CY1020", "2.4 MB", "41", true],
        ["CY1021 Lab manual", "CY1021", "6.8 MB", "132", true],
        ["Thermodynamics problem set 4", "CY1030", "0.9 MB", "58", false],
        ["¹H NMR chemical shift cheat sheet", "CY2010", "0.4 MB", "207", false],
      ].map(([title, code, size, downloads, starred]) => (
        <div key={String(title)} className={row}>
          <FileText size={16} className="shrink-0" style={{ color }} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.8125rem] font-semibold">{title}</p>
            <p className={mono}>{code} · {size}</p>
          </div>
          {starred ? <Star size={13} className="shrink-0 fill-[var(--highlight)] text-[var(--highlight)]" /> : null}
          <span className={cn(mono, "flex shrink-0 items-center gap-1")}>
            <Download size={11} /> {downloads}
          </span>
        </div>
      ))}
    </div>
  ),

  archive: (color) => (
    <div className="space-y-2">
      {[
        ["CY1020", "Organic Chemistry", "End Sem", "2025"],
        ["CY1020", "Organic Chemistry", "Mid Sem", "2025"],
        ["CY1010", "Inorganic Chemistry", "Quiz", "2025"],
        ["CY1030", "Physical Chemistry", "End Sem", "2024"],
      ].map(([code, subject, type, year]) => (
        <div key={`${code}${type}${year}`} className={row}>
          <span className="text-mono w-14 shrink-0 text-xs font-semibold" style={{ color }}>{code}</span>
          <p className="min-w-0 flex-1 truncate text-[0.8125rem] font-semibold">{subject}</p>
          <Chip color={color}>{type}</Chip>
          <span className={cn(mono, "shrink-0")}>{year}</span>
        </div>
      ))}
    </div>
  ),

  schedule: (color) => (
    <div className="space-y-0">
      {[
        ["09:00", "CY1010 Inorganic Chemistry", "Lecture · CRC 102", color],
        ["11:00", "CY1030 Thermodynamics", "Lecture · CRC 204", color],
        ["14:00", "CY1021 Analytical Lab", "Lab · Lab B", "var(--mod-archive)"],
      ].map(([time, subject, where, band], index, all) => (
        <div key={time} className="flex gap-3">
          <span className={cn(mono, "w-10 shrink-0 pt-3 text-right")}>{time}</span>
          <div className="relative flex w-3 shrink-0 justify-center">
            <span aria-hidden="true" className={cn("absolute w-px bg-[var(--border-default)]", index === 0 ? "top-4" : "top-0", index === all.length - 1 ? "h-4" : "bottom-0")} />
            <span aria-hidden="true" className="relative mt-3.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--bg-base)]" style={{ background: band }} />
          </div>
          <div className={cn(row, "mb-2 flex-1")}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.8125rem] font-semibold">{subject}</p>
              <p className={cn(mono, "flex items-center gap-1")}>
                <MapPin size={10} /> {where}
              </p>
            </div>
          </div>
        </div>
      ))}
    </div>
  ),

  tasks: (color) => (
    <div className="grid grid-cols-3 gap-2">
      {[
        ["Pending", [["Quiz 1 prep", "High"], ["Problem set 5", "Medium"]]],
        ["In progress", [["Lab report", "High"]]],
        ["Completed", [["Prelab", "Medium"]]],
      ].map(([column, cards]) => (
        <div key={String(column)} className="min-w-0">
          <p className="text-overline mb-2 truncate text-[0.625rem] text-[var(--fg-faint)]">{column}</p>
          <div className="space-y-2">
            {(cards as string[][]).map(([title, priority]) => (
              <div key={title} className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-raised)] p-2.5">
                <p className={cn("text-[0.75rem] font-semibold leading-snug", column === "Completed" && "text-[var(--fg-faint)] line-through")}>{title}</p>
                <span
                  className="mt-2 inline-block rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[0.625rem] font-semibold"
                  style={
                    priority === "High"
                      ? { color: "var(--error)", background: "var(--error-muted)" }
                      : { color, background: `color-mix(in oklab, ${color} 13%, transparent)` }
                  }
                >
                  {priority}
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  ),

  hub: (color) => (
    <div className="space-y-2.5">
      <div className="flex items-end gap-2">
        <Avatar name="Meera Subramanian" size={26} />
        <p className="max-w-[80%] rounded-[var(--radius-lg)] rounded-bl-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-raised)] px-3 py-2 text-[0.8125rem] leading-snug">
          For a difference of two readings it&apos;s <span className="text-mono">√2 × 0.05 mL</span>.
        </p>
      </div>
      <div className="flex justify-end">
        <p className="max-w-[80%] rounded-[var(--radius-lg)] rounded-br-[var(--radius-xs)] bg-[var(--accent)] px-3 py-2 text-[0.8125rem] leading-snug text-[var(--accent-fg)]">
          That&apos;s the bit I was missing. Thanks!
        </p>
      </div>
      <div className="flex items-end gap-2">
        <Avatar name="Meera Subramanian" size={26} />
        <p className="max-w-[80%] rounded-[var(--radius-lg)] rounded-bl-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-raised)] px-3 py-2 text-[0.8125rem] leading-snug">
          CRC reading room at 6 for the organic sheet?
        </p>
      </div>
      <p className={cn(mono, "flex items-center gap-1.5 pt-1")}>
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
        You both take CY1020 Organic Chemistry
      </p>
    </div>
  ),

  groups: (color) => (
    <div className="space-y-2">
      {[
        ["CY1020 Organic", "Organic Chemistry", "4", true],
        ["Thermo Doubts", "Physical Chemistry", "5", false],
        ["Spectroscopy Club", "Spectroscopy", "3", false],
      ].map(([name, topic, members, joined]) => (
        <div key={String(name)} className={row}>
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
            style={{ color, background: `color-mix(in oklab, ${color} 13%, transparent)` }}
          >
            <Users size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.8125rem] font-semibold">{name}</p>
            <p className={mono}>{topic} · {members} members</p>
          </div>
          <span
            className={cn(
              "shrink-0 rounded-[var(--radius-sm)] px-2 py-1 text-[0.6875rem] font-semibold",
              joined ? "border border-[var(--border-default)] text-[var(--fg-muted)]" : "bg-[var(--accent)] text-[var(--accent-fg)]",
            )}
          >
            {joined ? "Joined" : "Join"}
          </span>
        </div>
      ))}
    </div>
  ),
};
