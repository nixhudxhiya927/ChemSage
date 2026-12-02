import Link from "next/link";
import { LogoMark } from "@/components/brand/Logo";
import type { BondDeadline } from "@/components/bond/BondLine";
import { navItems, type ModuleKey } from "@/components/navItems";
import { ButtonLink } from "@/components/ui/Button";
import { createDemoDatabase } from "@/lib/demo/data";
import { isSupabaseConfigured } from "@/lib/env";
import { courseShort } from "@/lib/labels";
import { cn, minutesOf } from "@/lib/utils";
import { LandingHeader } from "./_landing/LandingHeader";
import { SampleDay, type SampleClassRow } from "./_landing/SampleDay";

/** The centred 1100px column, padded by the page margin on each side. */
const COLUMN = "mx-auto w-full max-w-[calc(var(--content-max)+var(--page-pad)*2)] px-[var(--page-pad)]";
const SECTION_GAP = "mt-20 sm:mt-24";

const MODULES: Array<{ key: ModuleKey; name: string; text: string }> = [
  { key: "vault", name: "Resource Vault", text: "Notes, lab manuals and reference tables by semester and course." },
  { key: "archive", name: "Past Papers", text: "End sem, mid sem, quiz and lab exam papers, searchable by course code or faculty." },
  { key: "schedule", name: "Class Planner", text: "The shared batch timetable, with lectures, labs and tutorials drawn as bonds." },
  { key: "tasks", name: "Task Board", text: "Lab reports, problem sets and quiz prep in To do, In progress and Done." },
  { key: "hub", name: "Direct Chats and Global Hub", text: "Messages with classmates and the department channel." },
  { key: "groups", name: "Study Circles", text: "Groups for a course, a lab batch or exam prep." },
];

const STEPS = [
  "Request access with your full name and roll number.",
  "A student admin checks the roll number against the department list and approves the account.",
  "Sign in with your roll number and password.",
];

const PRIVACY = [
  "No open sign-up: an admin approves every account.",
  "Files, papers and chats are visible only to signed-in members.",
  "Direct chats are between two people.",
  "Pages are not indexed by search engines.",
];

/**
 * The sample Wednesday from the demo timetable, reduced to plain values here on the server
 * (the bond kinds are read on the client), plus the nearest open deadline as one hexagon.
 */
function sampleWednesday(): { rows: SampleClassRow[]; deadline: BondDeadline | null } {
  const db = createDemoDatabase();
  const rows = db.schedule
    .filter((row) => row.day_of_week === "Wednesday")
    .map((row) => ({
      id: String(row.id),
      label: courseShort(String(row.subject)),
      room: row.room_no ? String(row.room_no) : null,
      start: minutesOf(String(row.start_time)),
      end: minutesOf(String(row.end_time)),
      type: String(row.type),
    }));

  const next = db.tasks
    .filter((task) => task.status !== "Completed" && typeof task.due_date === "string")
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))[0];
  // "CY1021 lab report, error analysis" is drawn as "CY1021 lab report"
  const deadline: BondDeadline | null = next
    ? { id: String(next.id), label: String(next.title).split(",")[0].trim(), at: null, state: "open" }
    : null;

  return { rows, deadline };
}

const FOOTER_LINKS = [
  { href: "/login", label: "Sign in" },
  { href: "/signup", label: "Request access" },
  { href: "/forgot-password", label: "Reset password" },
];

export default function LandingPage() {
  const demo = !isSupabaseConfigured();
  const sample = sampleWednesday();

  return (
    <div className="min-h-dvh bg-[var(--ground)] text-[var(--text)]">
      <LandingHeader />

      <main className={COLUMN}>
        {/* Hero: an 8-column headline over a 12-column bond-line day */}
        <section aria-labelledby="landing-title" className="pt-10 sm:pt-12">
          <h1 id="landing-title" className="text-display max-w-[var(--content-narrow)]">
            Notes, past papers and the batch timetable for IIT Madras Chemistry.
          </h1>
          <p className="mt-3 max-w-[var(--content-narrow)] text-base text-[var(--muted)]">
            A private workspace for BS, MSc and PhD students in the department. Sign in with your roll number.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center">
            <ButtonLink href="/login" variant="primary" block className="sm:w-auto">
              Sign in
            </ButtonLink>
            <ButtonLink href="/signup" variant="secondary" block className="sm:w-auto">
              Request access
            </ButtonLink>
          </div>
          {demo ? <p className="text-caption mt-2">Demo mode: sign in with any roll number and password.</p> : null}

          <figure className="mt-12">
            <figcaption className="text-caption mb-2">Sample timetable</figcaption>
            <div className="inner-card px-4 pb-4 pt-4">
              <SampleDay rows={sample.rows} deadline={sample.deadline} />
            </div>
          </figure>
        </section>

        {/* What is inside: six rows on rules, 6 + 6 */}
        <section aria-labelledby="landing-modules" className={SECTION_GAP}>
          <h2 id="landing-modules" className="text-2xl">
            What is inside
          </h2>
          <ul className="mt-6 grid grid-cols-1 gap-x-4 sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-3">
            {MODULES.map((module, index) => {
              const Icon = navItems.find((item) => item.key === module.key)?.icon;
              return (
                <li
                  key={module.key}
                  className={cn("border-t border-[var(--border)] py-5", index === 2 && "sm:border-b", index === MODULES.length - 1 && "border-b")}
                >
                  <h3 className="flex items-center gap-2 text-base font-medium">
                    {Icon ? <Icon size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-[var(--muted)]" /> : null}
                    {module.name}
                  </h3>
                  <p className="mt-1 text-sm text-[var(--muted)]">{module.text}</p>
                </li>
              );
            })}
          </ul>
        </section>

        {/* How access works: three tonal panels, 4/4/4 */}
        <section aria-labelledby="landing-access" className={SECTION_GAP}>
          <h2 id="landing-access" className="text-2xl">
            How access works
          </h2>
          <ol className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step} className="panel flex flex-col gap-3">
                <span className="text-kpi">{index + 1}</span>
                <p className="text-sm text-[var(--text)]">{step}</p>
              </li>
            ))}
          </ol>
          <Link href="/signup" className="text-link mt-2 text-sm">
            Request access
          </Link>
        </section>

        {/* Private to the department: 4 + 8 */}
        <section aria-labelledby="landing-privacy" className={cn(SECTION_GAP, "grid grid-cols-1 gap-x-4 gap-y-6 min-[1101px]:grid-cols-12")}>
          <h2 id="landing-privacy" className="text-2xl min-[1101px]:col-span-4">
            Private to the department
          </h2>
          <ul className="min-[1101px]:col-span-8">
            {PRIVACY.map((statement) => (
              <li key={statement} className="border-t border-[var(--border)] py-4 text-sm last:border-b">
                {statement}
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className={cn(COLUMN, SECTION_GAP)}>
        <div className="flex flex-col gap-3 border-t border-[var(--border)] py-6 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="flex min-w-0 items-start gap-3 text-sm sm:items-center">
            <LogoMark size={20} className="mt-0.5 sm:mt-0" />
            <p className="flex flex-wrap gap-x-3 text-[var(--muted)]">
              <span className="font-medium text-[var(--text)]">ChemSAGE</span>
              <span>For students of the Department of Chemistry, IIT Madras.</span>
            </p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6">
            {FOOTER_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="text-link text-sm font-normal text-[var(--muted)] hover:text-[var(--text)]">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
