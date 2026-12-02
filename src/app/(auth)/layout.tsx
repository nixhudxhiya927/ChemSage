import Link from "next/link";
import { AuthRouteGate } from "@/components/auth/RouteGate";
import { LogoMark, Wordmark } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

/*
 * Every auth form sits in the same frame, in the manner of an Apple ID page: a quiet bar
 * with the name, one centred card at a 440px measure on the grey canvas, and a single line
 * underneath. On a phone the card dissolves into the page so the form fills the screen.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthRouteGate>
      <div className="flex min-h-dvh w-full flex-col bg-[var(--ground)] text-[var(--text)] sm:bg-[var(--canvas)]">
        <header className="mx-auto flex h-14 w-full max-w-[calc(var(--content-max)+var(--page-pad)*2)] items-center justify-between px-[var(--page-pad)]">
          <Link href="/" aria-label="ChemSAGE home" className="-mx-2 flex min-h-11 items-center gap-2.5 rounded-full px-2">
            <LogoMark size={24} />
            <Wordmark />
          </Link>
          <ThemeToggle className="-mr-2" />
        </header>

        <main className="flex flex-1 items-start justify-center px-[var(--page-pad)] pb-10 pt-4 sm:items-center sm:pt-0">
          <div className="w-full max-w-[440px] animate-scale-in sm:rounded-[var(--radius-3xl)] sm:border sm:border-[var(--border)] sm:bg-[var(--ground)] sm:px-10 sm:py-10 sm:shadow-[var(--elev-md)]">
            <div className="mb-6 flex justify-center">
              <LogoMark size={44} />
            </div>
            {children}
          </div>
        </main>

        <footer className="px-[var(--page-pad)] pb-6 text-center text-xs text-[var(--muted)]">
          For students of the Department of Chemistry, IIT Madras.{" "}
          <Link href="/" className="text-link min-h-0 text-xs">
            Back to home
          </Link>
        </footer>
      </div>
    </AuthRouteGate>
  );
}
