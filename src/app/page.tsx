import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { navItems, type ModuleKey } from "@/components/navItems";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { ButtonLink } from "@/components/ui/Button";
import { isSupabaseConfigured } from "@/lib/env";

/*
 * The modules, set as a block of the periodic table. Symbols are invented
 * two-letter abbreviations that don't collide with real elements.
 */
const ELEMENTS: Array<{ key: ModuleKey; symbol: string }> = [
  { key: "vault", symbol: "Vt" },
  { key: "archive", symbol: "Pp" },
  { key: "schedule", symbol: "Pl" },
  { key: "tasks", symbol: "Tk" },
  { key: "hub", symbol: "Ch" },
  { key: "groups", symbol: "Ci" },
];

const STEPS = [
  { title: "Request access", body: "Sign up with your smail address. Your roll number, programme and batch are read from it." },
  { title: "Get approved", body: "A student admin checks every request against the department's roll list." },
  { title: "Sign in", body: "Use your roll number and password from any device. Your timetable and tasks are waiting." },
];

export default function LandingPage() {
  const demo = !isSupabaseConfigured();

  return (
    <div className="min-h-dvh bg-[var(--bg-base)] text-[var(--fg-default)]">
      <header className="mx-auto flex h-20 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link href="/" aria-label="ChemSAGE home">
          <Logo />
        </Link>
        <nav aria-label="Account" className="flex items-center gap-2">
          <ThemeToggle />
          {/* Wrapped: the button's own inline-flex would override a `hidden` class */}
          <span className="hidden sm:block">
            <ButtonLink href="/login" variant="ghost">
              Sign in
            </ButtonLink>
          </span>
          <ButtonLink href="/signup">Request access</ButtonLink>
        </nav>
      </header>

      <main>
        {/* ─── Hero ─────────────────────────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-5 pb-16 pt-16 sm:px-8 sm:pb-20 sm:pt-24">
          <h1 className="font-display max-w-[15ch] text-[clamp(2.75rem,7.2vw,5.75rem)] font-bold leading-[0.98]">
            The workspace for IIT Madras Chemistry students.
          </h1>
          <p className="mt-8 max-w-[52ch] text-[1.125rem] leading-relaxed text-[var(--fg-muted)]">
            Find lecture notes and past papers by course, keep your timetable and deadlines in one place, and talk to your
            batch. Open only to students of the department.
          </p>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/login" size="lg">
              Sign in
            </ButtonLink>
            <ButtonLink href="/signup" variant="secondary" size="lg">
              Request access
            </ButtonLink>
          </div>
          {demo ? (
            <p className="mt-6 max-w-[60ch] text-sm text-[var(--fg-muted)]">
              This copy runs without a database. Sign in with any roll number and password to look around the sample workspace.
            </p>
          ) : null}
        </section>

        {/* ─── The table ────────────────────────────────────────────────── */}
        <section aria-labelledby="modules-heading" className="mx-auto max-w-6xl px-5 pb-24 sm:px-8 sm:pb-32">
          <h2 id="modules-heading" className="sr-only">
            What is inside
          </h2>
          <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-lg)] border border-[var(--fg-default)] bg-[var(--fg-default)] lg:grid-cols-3">
            {ELEMENTS.map((element, index) => {
              const item = navItems.find((nav) => nav.key === element.key)!;
              return (
                <li key={element.key} className="bg-[var(--bg-base)]">
                  <Link
                    href={`/login?next=${item.href}`}
                    className="group flex h-full min-h-[13rem] flex-col p-5 transition-colors duration-200 hover:bg-[var(--fg-default)] hover:text-[var(--bg-base)] focus-visible:bg-[var(--fg-default)] focus-visible:text-[var(--bg-base)] focus-visible:outline-none sm:min-h-[16rem] sm:p-7"
                  >
                    <span className="text-sm tabular text-[var(--fg-muted)] transition-colors group-hover:text-[var(--bg-base)] group-focus-visible:text-[var(--bg-base)]">
                      {index + 1}
                    </span>
                    <span className="font-display mt-auto block text-[clamp(3.25rem,8vw,5.5rem)] font-bold leading-none">{element.symbol}</span>
                    <span className="mt-3 block text-[0.9375rem] font-semibold sm:text-base">{item.name}</span>
                    <span className="mt-1.5 hidden max-w-[34ch] text-sm leading-relaxed text-[var(--fg-muted)] transition-colors group-hover:text-[var(--bg-base)] group-focus-visible:text-[var(--bg-base)] sm:block">
                      {item.blurb}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        {/* ─── Access ───────────────────────────────────────────────────── */}
        <section className="border-t border-[var(--border-default)]">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-[1fr_2fr] lg:gap-20">
            <div>
              <h2 className="font-display text-[clamp(1.875rem,3.6vw,2.75rem)] font-bold leading-[1.05]">How you get in</h2>
              <p className="mt-4 max-w-[36ch] text-[0.9375rem] leading-relaxed text-[var(--fg-muted)]">
                Nothing here is public. Pages are hidden from search engines, and there are no ads or trackers.
              </p>
            </div>
            <ol className="grid gap-10 sm:grid-cols-3 sm:gap-8">
              {STEPS.map((step, index) => (
                <li key={step.title} className="border-t border-[var(--fg-default)] pt-5">
                  <span className="text-sm tabular text-[var(--fg-muted)]">Step {index + 1}</span>
                  <h3 className="mt-2 text-lg font-semibold">{step.title}</h3>
                  <p className="mt-2 text-[0.9375rem] leading-relaxed text-[var(--fg-muted)]">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-default)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex items-center gap-4">
            <Logo size={22} />
            <span className="text-sm text-[var(--fg-muted)]">Run by students of the IIT Madras Chemistry Department.</span>
          </div>
          <nav aria-label="Footer" className="flex gap-6 text-sm text-[var(--fg-muted)]">
            <Link href="/login" className="hover:text-[var(--fg-default)]">Sign in</Link>
            <Link href="/signup" className="hover:text-[var(--fg-default)]">Request access</Link>
            <a href="https://www.iitm.ac.in" target="_blank" rel="noopener noreferrer" className="hover:text-[var(--fg-default)]">
              iitm.ac.in
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
