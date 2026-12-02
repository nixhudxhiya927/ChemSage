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
 * The landing bar: 64px across the 1100px column, the mark and name on the left, Sign in
 * as a text button and Request access as a secondary pill on the right. No shadow; a 1px
 * rule appears once the page scrolls. On a phone Request access lives in the hero only.
 */
export function LandingHeader() {
  const scrolled = useSyncExternalStore(
    subscribeScroll,
    () => window.scrollY > 0,
    () => false,
  );

  return (
    <header
      className={cn(
        "sticky top-0 z-10 border-b bg-[var(--ground)] transition-[border-color] duration-[var(--t-ui)] ease-[var(--ease-out)]",
        scrolled ? "border-[var(--border)]" : "border-transparent",
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-[calc(var(--content-max)+var(--page-pad)*2)] items-center justify-between gap-4 px-[var(--page-pad)]">
        <Link href="/" aria-label="ChemSAGE home" className="-mx-2 flex min-h-11 items-center gap-2.5 rounded-full px-2">
          <LogoMark size={28} />
          <Wordmark />
        </Link>
        <nav aria-label="Account" className="flex items-center gap-2 sm:gap-4">
          <ThemeToggle />
          <ButtonLink href="/login" variant="text">
            Sign in
          </ButtonLink>
          {/* Wrapped: the button's own inline-flex would beat a hidden class on it */}
          <span className="hidden sm:block">
            <ButtonLink href="/signup" variant="secondary">
              Request access
            </ButtonLink>
          </span>
        </nav>
      </div>
    </header>
  );
}
