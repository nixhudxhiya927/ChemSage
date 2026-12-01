import Link from "next/link";
import { AuthRouteGate } from "@/components/auth/RouteGate";
import { Logo } from "@/components/brand/Logo";
import { Spectrum } from "@/components/brand/Spectrum";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

const FACTS: Array<[string, string]> = [
  ["Access", "IITM Chemistry roll numbers"],
  ["Approval", "By a student admin"],
  ["Privacy", "Not indexed, no ads"],
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthRouteGate>
      <div className="grid min-h-dvh w-full bg-[var(--bg-base)] lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]">
        {/* Brand panel */}
        <aside className="paper-grid relative hidden flex-col justify-between border-r border-[var(--border-default)] bg-[var(--bg-raised)] p-10 lg:flex xl:p-14">
          <Link href="/" aria-label="ChemSAGE home" className="w-fit">
            <Logo size={30} subtitle="IIT Madras · Chemistry" />
          </Link>

          <div className="max-w-lg">
            <h2 className="font-display text-[clamp(2.75rem,4.2vw,4rem)] font-bold leading-[0.96] tracking-[-0.02em]">
              One bench for the whole <span className="marker">semester</span>.
            </h2>
            <p className="mt-5 max-w-md text-base leading-relaxed text-[var(--fg-muted)]">
              Notes, past papers, your timetable, deadlines and study circles, kept in one place and private to the
              department.
            </p>
            <Spectrum className="mt-8 max-w-sm" height={12} />
          </div>

          <dl className="grid max-w-lg grid-cols-3 gap-6 border-t border-[var(--border-default)] pt-6">
            {FACTS.map(([term, value]) => (
              <div key={term}>
                <dt className="text-overline mb-1.5 text-[var(--fg-faint)]">{term}</dt>
                <dd className="text-[0.8125rem] font-semibold leading-snug">{value}</dd>
              </div>
            ))}
          </dl>
        </aside>

        {/* Form column */}
        <main className="flex min-h-dvh flex-col px-4 py-4 sm:px-8 sm:py-6">
          <div className="flex items-center justify-between">
            <Link href="/" aria-label="ChemSAGE home" className="lg:invisible">
              <Logo size={26} />
            </Link>
            <ThemeToggle />
          </div>
          <div className="flex flex-1 items-center justify-center py-8">
            <div className="w-full max-w-sm">{children}</div>
          </div>
        </main>
      </div>
    </AuthRouteGate>
  );
}
