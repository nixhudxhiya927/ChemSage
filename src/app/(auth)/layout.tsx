import Link from "next/link";
import { AuthRouteGate } from "@/components/auth/RouteGate";
import { LogoMark, Wordmark } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

/*
 * Every auth form sits in the same frame. Above 1100px: 6 + 6 inside the 1100px column,
 * vertically centred, a tonal panel naming the product on the left and the form at a
 * 400px measure on the right. Below that: one 400px column with the mark and name in a
 * 56px row above the form (16px margins on a phone).
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthRouteGate>
      <div className="flex min-h-dvh w-full flex-col bg-[var(--ground)] text-[var(--text)] min-[1101px]:justify-center">
        <div className="mx-auto grid w-full max-w-[calc(400px+var(--page-pad)*2)] px-[var(--page-pad)] pb-12 min-[1101px]:max-w-[calc(var(--content-max)+var(--page-pad)*2)] min-[1101px]:grid-cols-12 min-[1101px]:gap-4 min-[1101px]:py-12">
          <aside aria-label="ChemSAGE" className="min-[1101px]:col-span-6">
            {/* Phone and tablet: the mark and name in a 56px row */}
            <div className="flex h-14 items-center justify-between min-[1101px]:hidden">
              <Link href="/" aria-label="ChemSAGE home" className="-mx-2 flex min-h-11 items-center gap-2.5 rounded-full px-2">
                <LogoMark size={28} />
                <Wordmark />
              </Link>
              <ThemeToggle className="-mr-2" />
            </div>

            {/* Desktop: the tonal panel */}
            <div className="panel hidden h-full min-h-[520px] flex-col justify-between min-[1101px]:flex">
              <div className="flex items-start justify-between">
                <LogoMark size={40} />
                <ThemeToggle className="-m-1" />
              </div>
              <div>
                <Wordmark />
                <p className="mt-2 text-sm text-[var(--muted)]">For IIT Madras Chemistry students.</p>
                <Link href="/" className="text-link -mb-3 mt-3 text-sm">
                  Back to home
                </Link>
              </div>
            </div>
          </aside>

          <main className="pt-4 min-[1101px]:col-span-6 min-[1101px]:flex min-[1101px]:items-center min-[1101px]:justify-center min-[1101px]:pt-0">
            <div className="w-full max-w-[400px]">{children}</div>
          </main>
        </div>
      </div>
    </AuthRouteGate>
  );
}
