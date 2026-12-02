"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { LogoMark, Wordmark } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { ButtonLink } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

function subscribeScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

/**
 * A translucent bar in the manner of apple.com: the mark and name on the left, Sign in and
 * Request access on the right. The page shows through, blurred, once it scrolls under.
 */
export function LandingHeader() {
  const scrolled = useSyncExternalStore(
    subscribeScroll,
    () => window.scrollY > 8,
    () => false,
  );

  return (
    <header
      className={cn(
        "sticky top-0 z-20 border-b transition-[background-color,border-color] duration-[var(--t-ui)] ease-[var(--ease-out)]",
        scrolled
          ? "border-[var(--border)] bg-[color-mix(in_srgb,var(--ground)_78%,transparent)] backdrop-blur-xl backdrop-saturate-150"
          : "border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex h-14 w-full max-w-[calc(var(--content-max)+var(--page-pad)*2)] items-center justify-between gap-4 px-[var(--page-pad)]">
        <Link href="/" aria-label="ChemSAGE home" className="-mx-2 flex min-h-11 items-center gap-2.5 rounded-full px-2">
          <LogoMark size={26} />
          <Wordmark />
        </Link>
        <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
          <ThemeToggle />
          <ButtonLink href="/login" variant="ghost" size="sm" className="text-[var(--text)]">
            Sign in
          </ButtonLink>
          {/* Wrapped: the button's own inline-flex would beat a hidden class on it */}
          <span className="hidden sm:block">
            <ButtonLink href="/signup" variant="primary" size="sm">
              Request access
            </ButtonLink>
          </span>
        </nav>
      </div>
    </header>
  );
}
