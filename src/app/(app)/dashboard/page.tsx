"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, Download, FilePlus2, FileText, FolderOpen, Upload } from "lucide-react";
import { FileBadge } from "@/components/library/FileRow";
import { LockedScreen } from "@/components/ui/Feedback";
import { requestNew } from "@/lib/intent";
import { currentSemester, openLibraryFile, paperName, semesterLabel, type LibraryKind } from "@/lib/library";
import { supabase } from "@/lib/supabase";
import type { DownloadRecord, ExamPaper, ResourceItem, ScheduleEntry } from "@/lib/types";
import { cn, formatTime, longDate, minutesOf, timeAgo, timeAgoInline, weekdayName } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";

interface Contributions {
  papers: number;
  notes: number;
  downloads: number;
  recent: Array<{ kind: LibraryKind; item: ExamPaper | ResourceItem }>;
}

function greeting(now: Date) {
  const hour = now.getHours();
  if (hour < 5) return "Working late";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/**
 * Home, kept short on purpose: where to go, what you downloaded, what you gave back,
 * and today's classes.
 */
export default function DashboardPage() {
  const { profile } = useAuth();
  const router = useRouter();
  const [now] = useState(() => new Date());
  const [downloads, setDownloads] = useState<DownloadRecord[] | null>(null);
  const [mine, setMine] = useState<Contributions | null>(null);
  const [today, setToday] = useState<ScheduleEntry[] | null>(null);

  const userId = profile?.status === "active" ? profile.id : null;

  useEffect(() => {
    if (!userId) return;
    let alive = true;

    void supabase
      .from("downloads")
      .select(
        "id, user_id, paper_id, resource_id, downloaded_at, paper:exam_papers(id, title, exam_type, year, course_code, file_url, file_type), resource:resources(id, title, category, course_code, file_url, file_type)",
      )
      .eq("user_id", userId)
      .order("downloaded_at", { ascending: false })
      .limit(6)
      .then(({ data }) => alive && setDownloads(((data ?? []) as unknown as DownloadRecord[]).filter((row) => row.paper || row.resource)));

    void Promise.all([
      supabase.from("exam_papers").select("id, title, exam_type, year, course_code, semester, download_count, created_at, file_url, file_type, uploaded_by").eq("uploaded_by", userId).order("created_at", { ascending: false }),
      supabase.from("resources").select("id, title, category, course_code, semester, download_count, created_at, file_url, file_type, uploaded_by, tags").eq("uploaded_by", userId).order("created_at", { ascending: false }),
    ]).then(([papers, notes]) => {
      if (!alive) return;
      const paperRows = (papers.data ?? []) as ExamPaper[];
      const noteRows = (notes.data ?? []) as ResourceItem[];
      const recent = [
        ...paperRows.map((item) => ({ kind: "paper" as const, item })),
        ...noteRows.map((item) => ({ kind: "note" as const, item })),
      ]
        .sort((a, b) => b.item.created_at.localeCompare(a.item.created_at))
        .slice(0, 4);
      setMine({
        papers: paperRows.length,
        notes: noteRows.length,
        downloads: [...paperRows, ...noteRows].reduce((sum, row) => sum + (row.download_count ?? 0), 0),
        recent,
      });
    });

    void supabase
      .from("schedule")
      .select("id, subject, type, room_no, day_of_week, start_time, end_time, user_id")
      .eq("day_of_week", weekdayName(now))
      .order("start_time")
      .then(({ data }) => alive && setToday((data ?? []) as ScheduleEntry[]));

    return () => {
      alive = false;
    };
  }, [userId, now]);

  if (!profile) return null;
  if (profile.status !== "active") {
    return (
      <LockedScreen
        title={profile.status === "banned" ? "Your account is suspended" : "Your account is waiting for approval"}
        description={
          profile.status === "banned"
            ? "An admin has suspended this account. Contact the department admins if you think this is a mistake."
            : "An admin checks every new account against the department's roll list. You'll get a notification as soon as you're approved."
        }
      />
    );
  }

  const semester = currentSemester(profile.batch_year);
  const firstName = profile.name.trim().split(/\s+/)[0];
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const shortcuts = [
    { href: semester ? `/papers?sem=${semester}` : "/papers", icon: FileText, title: "Past papers", text: semester ? `For ${semesterLabel(semester).toLowerCase()} and every other` : "Every quiz, mid-sem and end-sem" },
    { href: semester ? `/vault?sem=${semester}` : "/vault", icon: FolderOpen, title: "Resource Vault", text: "Notes, lab manuals and references" },
    { href: "/schedule", icon: CalendarDays, title: "Class planner", text: "This week's timetable" },
  ];

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[var(--muted)]">
            {longDate(now)}
            {semester ? ` · ${semesterLabel(semester)}` : ""}
          </p>
          <h1 className="text-display mt-1">
            {greeting(now)}, {firstName}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => requestNew("/papers", router.push)}
          className="pressable inline-flex h-11 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary)] px-5 text-sm font-medium text-[var(--primary-ink)] hover:bg-[var(--primary-hover)]"
        >
          <FilePlus2 size={17} /> Contribute a paper
        </button>
      </header>

      {/* Where to go */}
      <nav aria-label="Shortcuts" className="stagger grid gap-3 sm:grid-cols-3">
        {shortcuts.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="pressable group flex items-center gap-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4 hover:bg-[var(--panel-hover)]"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--surface)] text-[var(--accent)]">
              <item.icon size={21} strokeWidth={1.8} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-[var(--text)]">{item.title}</span>
              <span className="block truncate text-xs text-[var(--muted)]">{item.text}</span>
            </span>
            <ArrowRight size={17} className="shrink-0 text-[var(--faint)] transition-transform duration-[var(--t-hover)] group-hover:translate-x-0.5 group-hover:text-[var(--text)]" />
          </Link>
        ))}
      </nav>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Recent downloads */}
        <Section title="Recent downloads" action={{ href: "/papers", label: "Browse papers" }}>
          {downloads === null ? (
            <ListSkeleton />
          ) : downloads.length === 0 ? (
            <Empty text="Files you download from Past Papers or the Vault show up here, so you can find them again." />
          ) : (
            <ul className="stagger">
              {downloads.map((row) => {
                const kind: LibraryKind = row.paper ? "paper" : "note";
                const item = (row.paper ?? row.resource)!;
                const title = row.paper ? paperName(row.paper) : row.resource!.title;
                const href = `${kind === "paper" ? "/papers" : "/vault"}?open=${item.id}`;
                return (
                  <li key={row.id} className="flex items-center gap-1 rounded-[var(--radius-md)] hover:bg-[var(--hover)]">
                    <Link href={href} className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2.5">
                      <FileBadge item={item} size={36} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-[var(--text)]">{title}</span>
                        <span className="block truncate text-xs text-[var(--muted)]">
                          {kind === "paper" ? "Past paper" : "Vault"} · {timeAgo(row.downloaded_at)}
                        </span>
                      </span>
                    </Link>
                    <button
                      type="button"
                      aria-label={`Download ${title} again`}
                      title="Download again"
                      onClick={() => void openLibraryFile(kind, item as ExamPaper | ResourceItem, "download")}
                      className="pressable mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--ground)] hover:text-[var(--accent)]"
                    >
                      <Download size={17} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        {/* Contributions */}
        <Section title="Your contributions" action={{ href: `/profile/${profile.id}`, label: "See all" }}>
          {mine === null ? (
            <ListSkeleton />
          ) : (
            <>
              <dl className="grid grid-cols-3 gap-2">
                {[
                  ["Papers", mine.papers],
                  ["Vault files", mine.notes],
                  ["Downloads", mine.downloads],
                ].map(([label, value]) => (
                  <div key={label as string} className="rounded-[var(--radius-inner)] bg-[var(--surface)] px-3 py-3">
                    <dt className="text-xs text-[var(--muted)]">{label}</dt>
                    <dd className="text-kpi mt-0.5 text-[26px] leading-8">{Number(value).toLocaleString("en-IN")}</dd>
                  </div>
                ))}
              </dl>
              {mine.recent.length === 0 ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-inner)] border border-dashed border-[var(--control)] px-4 py-3">
                  <p className="text-sm text-[var(--muted)]">Have a past paper or good notes? Share them with your batch.</p>
                  <button type="button" onClick={() => requestNew("/vault", router.push)} className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent-ink)] hover:underline">
                    <Upload size={15} /> Upload
                  </button>
                </div>
              ) : (
                <ul className="stagger mt-3">
                  {mine.recent.map(({ kind, item }) => (
                    <li key={item.id}>
                      <Link href={`${kind === "paper" ? "/papers" : "/vault"}?open=${item.id}`} className="flex items-center gap-3 rounded-[var(--radius-md)] px-2 py-2.5 hover:bg-[var(--hover)]">
                        <FileBadge item={item} size={36} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-[var(--text)]">{kind === "paper" ? paperName(item as ExamPaper) : (item as ResourceItem).title}</span>
                          <span className="block truncate text-xs text-[var(--muted)]">Added {timeAgoInline(item.created_at)}</span>
                        </span>
                        <span className="shrink-0 text-xs tabular text-[var(--muted)]">
                          {item.download_count} <Download size={12} className="inline align-[-1px]" aria-label="downloads" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Section>
      </div>

      {/* Today's classes */}
      <Section title={`Today, ${weekdayName(now)}`} action={{ href: "/schedule", label: "Full week" }}>
        {today === null ? (
          <ListSkeleton rows={2} />
        ) : today.length === 0 ? (
          <Empty text={`No classes on the timetable for ${weekdayName(now)}.`} />
        ) : (
          <ol className="stagger grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {today.map((entry) => {
              const start = minutesOf(entry.start_time);
              const end = minutesOf(entry.end_time);
              const live = nowMin >= start && nowMin < end;
              const past = nowMin >= end;
              return (
                <li
                  key={entry.id}
                  className={cn(
                    "flex items-center gap-3 rounded-[var(--radius-inner)] bg-[var(--surface)] px-4 py-3",
                    live && "shadow-[inset_3px_0_0_var(--accent)]",
                    past && "opacity-60",
                  )}
                >
                  <span className="w-14 shrink-0 text-sm font-semibold tabular text-[var(--text)]">{formatTime(entry.start_time)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-[var(--text)]">{entry.subject}</span>
                    <span className="block truncate text-xs text-[var(--muted)]">
                      {[entry.type, entry.room_no, `until ${formatTime(entry.end_time)}`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {live ? <span className="pill accent">Now</span> : null}
                </li>
              );
            })}
          </ol>
        )}
      </Section>
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3 px-1">
        <h2 className="text-h2">{title}</h2>
        {action ? (
          <Link href={action.href} className="text-sm font-medium text-[var(--accent-ink)] hover:underline">
            {action.label}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-[var(--radius-inner)] border border-dashed border-[var(--control)] px-4 py-5 text-center text-sm text-[var(--muted)]">{text}</p>;
}

function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3 px-2 py-1" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3">
          <span className="h-9 w-9 animate-skeleton rounded-[var(--radius-md)] bg-[var(--rule)]" />
          <span className="h-3 flex-1 animate-skeleton rounded bg-[var(--rule)]" />
        </div>
      ))}
    </div>
  );
}
