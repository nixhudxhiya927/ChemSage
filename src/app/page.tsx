import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { LogoMark } from "@/components/brand/Logo";
import { navItems, type ModuleKey } from "@/components/navItems";
import { ButtonLink } from "@/components/ui/Button";
import { isSupabaseConfigured } from "@/lib/env";
import { cn } from "@/lib/utils";
import { LandingHeader } from "./_landing/LandingHeader";
import { FilterShot, PapersWindow, PeopleShot, PlannerShot, VaultShot } from "./_landing/ProductShots";
import { Reveal } from "./_landing/Reveal";

/** The centred 1100px column, padded by the page margin on each side. */
const COLUMN = "mx-auto w-full max-w-[calc(var(--content-max)+var(--page-pad)*2)] px-[var(--page-pad)]";
const EYEBROW = "text-sm font-semibold text-[var(--accent-ink)]";
const SECTION_TITLE = "font-display text-[clamp(28px,4.2vw,44px)] font-semibold leading-[1.08] tracking-[-0.025em] text-[var(--text)]";

const FEATURES: Array<{ key: ModuleKey; title: string; text: string; shot: React.ReactNode; wide?: boolean }> = [
  {
    key: "papers",
    title: "Find the paper you need in three taps.",
    text: "Pick a semester, a course, a year and an exam type. Search reads course codes, faculty names and titles, so “cy1020 end sem” just works.",
    shot: <FilterShot />,
    wide: true,
  },
  {
    key: "vault",
    title: "Notes, filed where you'd look.",
    text: "Lecture notes, lab manuals and references sit under their semester and course. Upload yours in a few seconds.",
    shot: <VaultShot />,
  },
  {
    key: "schedule",
    title: "The batch timetable, kept by the batch.",
    text: "Lectures, labs and tutorials on one shared week. Anyone in the batch can fix a room change.",
    shot: <PlannerShot />,
  },
  {
    key: "people",
    title: "Everyone in the department, one search away.",
    text: "Roll number, institute email, and a phone number when its owner chooses to share it. Reach out on whatever app you already use.",
    shot: <PeopleShot />,
    wide: true,
  },
];

const STEPS = [
  { title: "Request access", text: "Use your smail.iitm.ac.in address. Your roll number is read from it." },
  { title: "We check your roll number", text: "It's matched against the department list. Listed students are approved straight away." },
  { title: "A student admin confirms", text: "Anyone not on the list waits for an admin. Then sign in with your roll number." },
];

const PRIVACY = [
  "No open sign-up. Every account belongs to a verified Chemistry student.",
  "Papers, notes and the directory are visible only to signed-in members.",
  "Your phone number is shown only if you switch it on.",
  "Pages are kept out of search engines.",
];

const FOOTER_LINKS = [
  { href: "/login", label: "Sign in" },
  { href: "/signup", label: "Request access" },
  { href: "/forgot-password", label: "Reset password" },
];

export default function LandingPage() {
  const demo = !isSupabaseConfigured();

  return (
    <div className="min-h-dvh overflow-x-clip bg-[var(--ground)] text-[var(--text)]">
      <LandingHeader />

      <main>
        {/* ─── Hero ─────────────────────────────────────────────────────── */}
        <section aria-labelledby="landing-title" className={cn(COLUMN, "pt-14 text-center sm:pt-20")}>
          <Reveal>
            <p className={EYEBROW}>For the Department of Chemistry, IIT Madras</p>
            <h1
              id="landing-title"
              className="font-display mx-auto mt-4 max-w-[15ch] text-[clamp(40px,7.2vw,var(--fs-hero))] font-semibold leading-[1.04] tracking-[-0.035em] text-[var(--text)]"
            >
              Every past paper. Every set of notes.
            </h1>
            <p className="font-display mx-auto mt-3 max-w-[22ch] text-[clamp(26px,3.6vw,40px)] font-semibold leading-[1.1] tracking-[-0.025em] text-[var(--muted)]">
              Filed by semester and course.
            </p>
            <p className="mx-auto mt-6 max-w-[34rem] text-[length:var(--fs-lead)] leading-[var(--lh-lead)] text-[var(--muted)]">
              ChemSAGE is the department&apos;s shared library. Find what you need before the exam, add what you have after it.
            </p>
            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <ButtonLink href="/signup" variant="primary" size="lg">
                Request access
              </ButtonLink>
              <ButtonLink href="/login" variant="secondary" size="lg">
                Sign in
              </ButtonLink>
            </div>
            {demo ? <p className="text-caption mt-4">Demo mode: sign in with any roll number and password.</p> : null}
          </Reveal>

          <Reveal delay={120} className="mx-auto mt-14 max-w-[980px] text-left sm:mt-20">
            <PapersWindow />
          </Reveal>
        </section>

        {/* ─── Features ─────────────────────────────────────────────────── */}
        <section aria-labelledby="landing-features" className={cn(COLUMN, "mt-28 sm:mt-36")}>
          <Reveal className="max-w-[40rem]">
            <p className={EYEBROW}>What&apos;s inside</p>
            <h2 id="landing-features" className={cn(SECTION_TITLE, "mt-3")}>
              Four things, done properly.
            </h2>
            <p className="mt-4 text-[length:var(--fs-lead)] leading-[var(--lh-lead)] text-[var(--muted)]">
              No feeds, no chat rooms, no clutter. The library you open before an exam, the timetable you check every morning, and a way to find classmates.
            </p>
          </Reveal>

          <ul className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-5">
            {FEATURES.map((feature, index) => {
              const item = navItems.find((entry) => entry.key === feature.key);
              const Icon = item?.icon;
              return (
                <Reveal
                  as="li"
                  key={feature.key}
                  delay={(index % 2) * 80}
                  className={cn(
                    "flex flex-col gap-6 rounded-[var(--radius-3xl)] bg-[var(--surface)] p-6 sm:p-8",
                    feature.wide ? "lg:col-span-3" : "lg:col-span-2",
                  )}
                >
                  <div>
                    <p className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                      {Icon ? <Icon size={17} strokeWidth={2} aria-hidden="true" className="text-[var(--accent)]" /> : null}
                      {item?.name}
                    </p>
                    <h3 className="font-display mt-3 text-[clamp(22px,2.4vw,26px)] font-semibold leading-tight tracking-[-0.02em] text-[var(--text)]">{feature.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{feature.text}</p>
                  </div>
                  <div className="mt-auto">{feature.shot}</div>
                </Reveal>
              );
            })}
          </ul>
        </section>

        {/* ─── How access works ─────────────────────────────────────────── */}
        <section aria-labelledby="landing-access" className={cn(COLUMN, "mt-28 sm:mt-36")}>
          <Reveal className="max-w-[40rem]">
            <p className={EYEBROW}>How access works</p>
            <h2 id="landing-access" className={cn(SECTION_TITLE, "mt-3")}>
              Made for the department. Only the department.
            </h2>
          </Reveal>
          <ol className="mt-12 grid grid-cols-1 gap-x-8 gap-y-10 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <Reveal as="li" key={step.title} delay={index * 80} className="border-t border-[var(--border)] pt-6">
                <span className="font-display text-[44px] font-semibold leading-none tracking-[-0.03em] text-[var(--faint)] tabular">{index + 1}</span>
                <h3 className="mt-4 text-[length:var(--fs-lead)] font-semibold text-[var(--text)]">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">{step.text}</p>
              </Reveal>
            ))}
          </ol>
        </section>

        {/* ─── Privacy ──────────────────────────────────────────────────── */}
        <section aria-labelledby="landing-privacy" className={cn(COLUMN, "mt-28 sm:mt-36")}>
          <Reveal className="grid grid-cols-1 gap-x-12 gap-y-8 rounded-[var(--radius-3xl)] bg-[var(--surface)] p-6 sm:p-10 lg:grid-cols-2">
            <div>
              <p className={EYEBROW}>Privacy</p>
              <h2 id="landing-privacy" className={cn(SECTION_TITLE, "mt-3")}>
                Private by default.
              </h2>
            </div>
            <ul className="space-y-4">
              {PRIVACY.map((statement) => (
                <li key={statement} className="flex gap-3 text-[length:var(--fs-body)] leading-relaxed text-[var(--text)]">
                  <Check size={18} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--accent)]" />
                  {statement}
                </li>
              ))}
            </ul>
          </Reveal>
        </section>

        {/* ─── Closing call to action ───────────────────────────────────── */}
        <section aria-labelledby="landing-cta" className={cn(COLUMN, "mt-28 text-center sm:mt-36")}>
          <Reveal>
            <h2 id="landing-cta" className={cn(SECTION_TITLE, "mx-auto max-w-[18ch]")}>
              Your next exam is easier with last year&apos;s paper.
            </h2>
            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <ButtonLink href="/signup" variant="primary" size="lg">
                Request access
              </ButtonLink>
              <Link href="/login" className="text-link justify-center gap-1 text-[length:var(--fs-lead)]">
                Sign in <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className={cn(COLUMN, "mt-28 sm:mt-36")}>
        <div className="flex flex-col gap-4 border-t border-[var(--border)] py-8 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="flex min-w-0 items-center gap-3 text-sm">
            <LogoMark size={20} />
            <p className="text-[var(--muted)]">
              <span className="font-medium text-[var(--text)]">ChemSAGE</span> · Run by students of the Department of Chemistry, IIT Madras.
            </p>
          </div>
          <nav aria-label="Footer" className="-ml-1 flex flex-wrap gap-x-5">
            {FOOTER_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="text-link px-1 text-sm font-normal text-[var(--muted)] hover:text-[var(--text)]">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
