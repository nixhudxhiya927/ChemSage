import Link from "next/link";
import { ArrowRight, ArrowUpRight, Ban, EyeOff, FlaskConical, ListChecks, Lock, Radio, Sigma, UserCheck } from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/Logo";
import { Spectrum } from "@/components/brand/Spectrum";
import { ModuleExplorer } from "@/components/landing/ModuleExplorer";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { ButtonLink } from "@/components/ui/Button";
import { isSupabaseConfigured } from "@/lib/env";

/* ─── A week on ChemSAGE ─────────────────────────────────────────────────── */

const WEEK = [
  {
    when: "Mon · 08:55",
    title: "Know where to be",
    body: "The planner already has it: CY1010 in CRC 102, then thermodynamics at eleven, lab at two.",
    module: "Class Planner",
    color: "var(--mod-schedule)",
  },
  {
    when: "Wed · after lab",
    title: "Find what the batch shared",
    body: "The manual, a classmate's titre readings and last year's sample report are filed under the course in the Vault.",
    module: "Resource Vault",
    color: "var(--mod-vault)",
  },
  {
    when: "Thu · 22:10",
    title: "See what's due",
    body: "The lab report sits in “In progress”, flagged high, due tomorrow. Ask the circle about the error analysis.",
    module: "Task Board · Circles",
    color: "var(--mod-tasks)",
  },
  {
    when: "Quiz week",
    title: "Practise on the real thing",
    body: "Pull every quiz and end-sem for the course by year and faculty. No digging through old chat exports.",
    module: "Past Papers",
    color: "var(--mod-archive)",
  },
];

/* ─── Certificate of analysis: every row is something the code enforces ──── */

const ASSAY = [
  {
    icon: UserCheck,
    test: "Who can sign up",
    spec: "@smail.iitm.ac.in addresses with a Chemistry roll number",
    result: "Enforced",
  },
  {
    icon: Lock,
    test: "Who gets in",
    spec: "Every new account waits for approval by a student admin",
    result: "Enforced",
  },
  {
    icon: EyeOff,
    test: "Search engines",
    spec: "Pages are marked noindex and the workspace sits behind sign-in",
    result: "Not indexed",
  },
  {
    icon: Ban,
    test: "Advertising and trackers",
    spec: "No ad network, no analytics script, fonts served from this site",
    result: "None detected",
  },
];

export default function LandingPage() {
  const demo = !isSupabaseConfigured();

  return (
    <div className="relative min-h-dvh bg-[var(--bg-base)] text-[var(--fg-default)]">
      {/* ─── Header ───────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-50 border-b border-[var(--border-default)] bg-[var(--bg-base)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" aria-label="ChemSAGE home">
            <Logo size={26} />
          </Link>

          <nav aria-label="Sections" className="hidden items-center gap-1 text-[0.8125rem] font-medium text-[var(--fg-muted)] md:flex">
            {[
              ["Modules", "#modules"],
              ["A week", "#week"],
              ["Privacy", "#privacy"],
            ].map(([label, href]) => (
              <a key={href} href={href} className="rounded-[var(--radius-md)] px-3 py-1.5 transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]">
                {label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <ButtonLink href="/signup" variant="ghost" size="sm" className="hidden h-9 sm:inline-flex">
              Request access
            </ButtonLink>
            <ButtonLink href="/login" size="sm" className="h-9">
              Sign in
            </ButtonLink>
          </div>
        </div>
      </header>

      <main>
        {/* ═══ Hero ═════════════════════════════════════════════════════════ */}
        <section className="paper-grid relative overflow-hidden border-b border-[var(--border-default)]">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:pb-24">
            <div className="animate-slide-up">
              <p className="text-overline mb-5 flex items-center gap-2 text-[var(--fg-muted)]">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[var(--accent)]" />
                IIT Madras · Department of Chemistry
              </p>

              <h1 className="font-display text-[clamp(2.9rem,8vw,5.25rem)] font-bold leading-[0.96] tracking-[-0.02em]">
                Your semester, properly <span className="marker">labelled</span>.
              </h1>

              <p className="mt-6 max-w-xl text-[1.0625rem] leading-relaxed text-[var(--fg-muted)]">
                ChemSAGE keeps the notes, past papers, timetable, deadlines and study circles of IITM Chemistry in one
                place: filed by course, findable in seconds, and open only to the department.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <ButtonLink href="/login" size="lg" className="group">
                  Sign in to the workspace
                  <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
                </ButtonLink>
                <ButtonLink href="/signup" variant="secondary" size="lg">
                  Request access
                </ButtonLink>
              </div>

              {demo ? (
                <p className="mt-5 flex max-w-xl items-start gap-2 rounded-[var(--radius-md)] border border-[var(--warning-border)] bg-[var(--warning-muted)] px-3 py-2 text-[0.8125rem] font-medium text-[var(--warning)]">
                  <FlaskConical size={15} className="mt-0.5 shrink-0" />
                  <span>
                    Demo mode: no Supabase project is configured, so sign in with any roll number and password to explore
                    the workspace with sample data.
                  </span>
                </p>
              ) : (
                <p className="mt-5 max-w-md text-[0.8125rem] leading-relaxed text-[var(--fg-faint)]">
                  Sign in with your <span className="text-mono text-[var(--fg-muted)]">@smail.iitm.ac.in</span> roll number.
                  New accounts are approved by a student admin.
                </p>
              )}
            </div>

            <HeroLabel />
          </div>
        </section>

        {/* ═══ Modules ══════════════════════════════════════════════════════ */}
        <section id="modules" className="scroll-mt-14 border-b border-[var(--border-default)] px-4 py-20 sm:px-6 sm:py-24">
          <div className="mx-auto max-w-6xl">
            <div className="mb-10 max-w-2xl">
              <p className="text-overline mb-3 text-[var(--accent)]">The shelf</p>
              <h2 className="font-display text-[clamp(2rem,4.5vw,3rem)] font-bold leading-[1.02] tracking-[-0.01em]">
                Seven modules. One pigment each.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[var(--fg-muted)]">
                Every part of the workspace wears its own colour, the way reagent bottles wear a band. Viridian is always
                the Vault, cerulean is always the Planner, and you never have to wonder where you are.
              </p>
            </div>

            <ModuleExplorer />
          </div>
        </section>

        {/* ═══ A week ═══════════════════════════════════════════════════════ */}
        <section id="week" className="scroll-mt-14 border-b border-[var(--border-default)] bg-[var(--bg-raised)] px-4 py-20 sm:px-6 sm:py-24">
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="text-overline mb-3 text-[var(--accent)]">In practice</p>
              <h2 className="font-display text-[clamp(2rem,4.5vw,3rem)] font-bold leading-[1.02] tracking-[-0.01em]">
                A week on ChemSAGE
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[var(--fg-muted)]">
                It replaces the drive folder nobody can navigate, the group chat that buried the file you need, and the
                deadline you only remembered at midnight.
              </p>
            </div>

            <ol className="relative grid gap-x-6 gap-y-10 md:grid-cols-4">
              {/* The week's baseline */}
              <span aria-hidden="true" className="absolute left-[5px] top-2 h-[calc(100%-1rem)] w-px bg-[var(--border-default)] md:left-0 md:top-[5px] md:h-px md:w-full" />
              {WEEK.map((moment) => (
                <li key={moment.when} className="relative pl-7 md:pl-0 md:pt-8">
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full ring-4 ring-[var(--bg-raised)] md:top-0"
                    style={{ background: moment.color }}
                  />
                  <p className="text-mono mb-2 text-[0.75rem] font-medium text-[var(--fg-faint)]">{moment.when}</p>
                  <h3 className="font-display text-xl font-semibold leading-tight">{moment.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">{moment.body}</p>
                  <p className="text-overline mt-3 flex items-center gap-1.5 text-[0.625rem]" style={{ color: moment.color }}>
                    <span aria-hidden="true" className="h-2 w-2 rounded-[2px]" style={{ background: moment.color }} />
                    {moment.module}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ═══ Privacy ══════════════════════════════════════════════════════ */}
        <section id="privacy" className="scroll-mt-14 border-b border-[var(--border-default)] px-4 py-20 sm:px-6 sm:py-24">
          <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
            <div>
              <p className="text-overline mb-3 text-[var(--accent)]">Privacy</p>
              <h2 className="font-display text-[clamp(2rem,4.5vw,3rem)] font-bold leading-[1.02] tracking-[-0.01em]">
                Certificate of analysis
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[var(--fg-muted)]">
                A reagent ships with a sheet that says exactly what is in the bottle. This is ours. Each line is a rule
                the software enforces, not a promise.
              </p>
            </div>

            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-raised)] shadow-[var(--elev-md)]">
              <div className="flex items-center justify-between gap-4 bg-[var(--accent)] px-5 py-2.5 text-[var(--accent-fg)]">
                <span className="text-overline text-[var(--accent-fg)]">ChemSAGE · Access &amp; data</span>
                <span className="text-overline hidden text-[var(--accent-fg)] opacity-80 sm:inline">Test / Specification / Result</span>
              </div>
              <dl>
                {ASSAY.map((row) => (
                  <div
                    key={row.test}
                    className="grid gap-x-5 gap-y-1 border-b border-[var(--border-subtle)] px-5 py-4 last:border-b-0 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] sm:items-center"
                  >
                    <dt className="flex items-center gap-2.5 text-sm font-semibold">
                      <row.icon size={16} className="shrink-0 text-[var(--accent)]" />
                      {row.test}
                    </dt>
                    <dd className="text-sm leading-relaxed text-[var(--fg-muted)]">{row.spec}</dd>
                    <dd className="text-overline w-fit rounded-[var(--radius-sm)] border border-[var(--success-border)] bg-[var(--success-muted)] px-2 py-1 text-[0.625rem] text-[var(--success)]">
                      {row.result}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        {/* ═══ Call to action ═══════════════════════════════════════════════ */}
        <section className="paper-grid px-4 py-20 sm:px-6 sm:py-24">
          <div className="mx-auto max-w-3xl text-center">
            <LogoMark size={44} className="mx-auto mb-6" />
            <h2 className="font-display text-[clamp(2.25rem,5.5vw,3.75rem)] font-bold leading-[0.98] tracking-[-0.02em]">
              The bench is set up.
            </h2>
            <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-[var(--fg-muted)]">
              If you study Chemistry at IIT Madras, your roll number is your key.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <ButtonLink href="/login" size="lg" className="group w-full sm:w-auto">
                Sign in
                <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
              </ButtonLink>
              <ButtonLink href="/signup" variant="secondary" size="lg" className="w-full sm:w-auto">
                Request access
              </ButtonLink>
            </div>
          </div>
        </section>
      </main>

      {/* ─── Footer ───────────────────────────────────────────────────────── */}
      <footer className="border-t border-[var(--border-default)] bg-[var(--bg-raised)] px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <Spectrum className="mb-8" height={6} />
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div>
              <Logo size={24} />
              <p className="mt-3 max-w-sm text-[0.8125rem] leading-relaxed text-[var(--fg-muted)]">
                A private workspace for the IIT Madras Chemistry Department, built and run by its students.
              </p>
            </div>
            <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[0.8125rem] font-medium text-[var(--fg-muted)]">
              <Link href="/login" className="transition-colors hover:text-[var(--fg-default)]">Sign in</Link>
              <Link href="/signup" className="transition-colors hover:text-[var(--fg-default)]">Request access</Link>
              <a
                href="https://www.iitm.ac.in"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 transition-colors hover:text-[var(--fg-default)]"
              >
                IIT Madras <ArrowUpRight size={13} />
              </a>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}

/* ─── Hero label ─────────────────────────────────────────────────────────── */

/** ChemSAGE described the way a reagent bottle is: band, name, contents, handling. */
function HeroLabel() {
  return (
    <div className="relative mx-auto w-full max-w-md animate-slide-up lg:mx-0 lg:ml-auto" style={{ animationDelay: "90ms" }}>
      <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-raised)] shadow-[var(--elev-lg)]">
        <div className="flex items-center justify-between bg-[var(--accent)] px-5 py-2.5">
          <span className="text-overline text-[var(--accent-fg)]">Student workspace</span>
          <span className="text-overline text-[var(--accent-fg)] opacity-80">CY · IITM</span>
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex items-center gap-4">
            <LogoMark size={56} />
            <div>
              <p className="font-display text-[2.5rem] font-bold leading-none tracking-tight">
                Chem<span className="text-[var(--accent)]">SAGE</span>
              </p>
              <p className="mt-1.5 text-sm text-[var(--fg-muted)]">Seven modules, one sign-in.</p>
            </div>
          </div>

          <dl className="mt-6 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-default)] text-sm">
            {[
              ["Contents", "Vault · Papers · Planner · Tasks · Chats · Circles"],
              ["Grade", "BS · MSc · PhD"],
              ["Access", "@smail.iitm.ac.in roll numbers"],
              ["Storage", "Private. Not indexed. No ads."],
            ].map(([term, value]) => (
              <div key={term} className="grid grid-cols-[5.5rem_1fr] gap-3 py-2.5">
                <dt className="text-overline pt-0.5 text-[var(--fg-faint)]">{term}</dt>
                <dd className="font-medium leading-snug">{value}</dd>
              </div>
            ))}
          </dl>

          <Spectrum className="mt-5" height={12} />
          <p className="text-overline mt-2 text-[0.625rem] text-[var(--fg-faint)]">Emission spectrum · one line per module</p>

          <ul className="mt-5 grid grid-cols-3 gap-2 text-center">
            {[
              { icon: Lock, label: "Dept. only" },
              { icon: Sigma, label: "LaTeX in chat" },
              { icon: Radio, label: "Live updates" },
            ].map((item) => (
              <li key={item.label} className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-base)] px-2 py-3">
                <item.icon size={17} className="mx-auto mb-1.5 text-[var(--accent)]" />
                <span className="text-[0.6875rem] font-semibold text-[var(--fg-muted)]">{item.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Two smaller labels, as they appear inside the workspace */}
      <div className="absolute -bottom-14 -right-5 hidden w-52 rotate-2 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-raised)] shadow-[var(--elev-md)] xl:block">
        <span aria-hidden="true" className="block h-1.5" style={{ background: "var(--mod-tasks)" }} />
        <div className="p-3">
          <p className="text-overline mb-1 flex items-center gap-1.5 text-[0.625rem]" style={{ color: "var(--mod-tasks)" }}>
            <ListChecks size={11} /> Due tomorrow
          </p>
          <p className="text-[0.8125rem] font-semibold leading-tight">CY1021 lab report</p>
          <p className="text-mono mt-1 text-[0.6875rem] text-[var(--fg-faint)]">Error analysis · High</p>
        </div>
      </div>
    </div>
  );
}
