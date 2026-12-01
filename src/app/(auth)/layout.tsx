import Link from "next/link";
import { AuthRouteGate } from "@/components/auth/RouteGate";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthRouteGate>
      <div className="grid min-h-dvh w-full bg-[var(--bg-base)] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* Inverted panel: black in light mode, white in dark mode */}
        <aside className="hidden flex-col justify-between bg-[var(--fg-default)] p-12 text-[var(--bg-base)] lg:flex xl:p-16">
          <Link href="/" className="font-display w-fit text-xl font-bold" aria-label="ChemSAGE home">
            ChemSAGE
          </Link>
          <p className="font-display max-w-[14ch] text-[clamp(2.75rem,4.4vw,4.25rem)] font-bold leading-[1]">
            Notes, papers, timetable and your batch, together.
          </p>
          <p className="max-w-[44ch] text-[0.9375rem] leading-relaxed opacity-70">
            For students of the IIT Madras Chemistry Department. Every account is approved by a student admin.
          </p>
        </aside>

        <main className="flex min-h-dvh flex-col px-5 py-5 sm:px-10">
          <div className="flex items-center justify-between">
            <Link href="/" aria-label="ChemSAGE home" className="lg:invisible">
              <Logo size={24} />
            </Link>
            <ThemeToggle />
          </div>
          <div className="flex flex-1 items-center justify-center py-12">
            <div className="w-full max-w-sm">{children}</div>
          </div>
        </main>
      </div>
    </AuthRouteGate>
  );
}
