"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Search, X } from "lucide-react";
import { AccountMenu } from "@/components/AccountMenu";
import { CommandPalette } from "@/components/CommandPalette";
import { MobileTabBar } from "@/components/MobileTabBar";
import { Sidebar } from "@/components/Sidebar";
import { AppRouteGate } from "@/components/auth/RouteGate";
import { SampleNotice } from "@/components/ui/Kit";
import { LogoMark, Wordmark } from "@/components/brand/Logo";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { isDemoMode } from "@/lib/supabase";

const COLLAPSE_KEY = "chemsage-sidebar-collapsed";
const roundButton =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition-colors duration-[var(--t-ui)] hover:bg-[var(--hover)] hover:text-[var(--text)]";

/**
 * Laid out like Google's apps: a full-width top bar, navigation on the grey
 * canvas, and the page itself on a rounded sheet.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Conversations fill the sheet edge to edge, like an inbox; other pages get page margins
  const fullBleed = pathname.startsWith("/hub") || /^\/groups\/[^/]+/.test(pathname);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // The shell renders only on the client (after the auth check), so storage is readable here
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setDrawerOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  /** Desktop: rail and drawer swap. Phone: the drawer slides over the page. */
  const toggleMenu = () => {
    if (window.matchMedia("(min-width: 768px)").matches) {
      setCollapsed((current) => {
        try {
          window.localStorage.setItem(COLLAPSE_KEY, current ? "0" : "1");
        } catch {
          // Not persisted; fine.
        }
        return !current;
      });
    } else {
      setDrawerOpen(true);
    }
  };

  return (
    <AppRouteGate>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:rounded-full focus:bg-[var(--primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-[var(--primary-ink)]"
      >
        Skip to content
      </a>

      <div className="flex h-dvh w-full flex-col overflow-hidden bg-[var(--ground)] text-[var(--text)] md:bg-[var(--canvas)]">
        {/* ─── Top bar ──────────────────────────────────────────────────── */}
        <header className="flex h-[var(--topbar-h)] shrink-0 items-center gap-1 px-2 md:px-3">
          <button type="button" onClick={toggleMenu} aria-label="Main menu" className={roundButton}>
            <Menu size={22} />
          </button>
          <Link href="/dashboard" className="mr-2 flex min-h-11 shrink-0 items-center gap-2.5 rounded-full py-2 pl-1 pr-3 md:w-[10.5rem]" aria-label="ChemSAGE dashboard">
            <LogoMark size={26} />
            <Wordmark className="max-[359px]:hidden" />
          </Link>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="hidden h-12 w-full max-w-[44rem] items-center gap-4 rounded-full bg-[var(--hover)] px-5 text-left text-sm text-[var(--muted)] transition-[background-color,box-shadow] duration-[var(--t-ui)] hover:bg-[var(--ground)] hover:shadow-[var(--elev-md)] md:flex"
          >
            <Search size={20} className="shrink-0" />
            <span className="flex-1 truncate">Search notes, papers, people</span>
            <kbd className="hidden font-sans text-xs text-[var(--muted)] lg:inline">Ctrl K</kbd>
          </button>

          <div className="ml-auto flex items-center gap-1">
            {isDemoMode ? (
              <span
                title="No database is connected, so you are looking at sample data. Changes disappear on reload."
                className="mr-1 hidden rounded-full px-3 py-1 text-xs text-[var(--muted)] shadow-[inset_0_0_0_1px_var(--control)] lg:inline-block"
              >
                Demo data
              </span>
            ) : null}
            <button type="button" onClick={() => setPaletteOpen(true)} aria-label="Search" className={`${roundButton} md:hidden`}>
              <Search size={21} />
            </button>
            <ThemeToggle className="hidden h-12 w-12 sm:flex" />
            <NotificationBell />
            <div className="ml-1">
              <AccountMenu />
            </div>
          </div>
        </header>

        {/* ─── Navigation + sheet ───────────────────────────────────────── */}
        <div className="flex min-h-0 flex-1">
          <aside className="hidden shrink-0 md:block">
            <Sidebar collapsed={collapsed} />
          </aside>

          <main
            id="main"
            tabIndex={-1}
            className="relative min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-[var(--ground)] outline-none md:mb-4 md:mr-4 md:rounded-[var(--radius-sheet)]"
          >
            {fullBleed ? (
              <div className="h-full">{children}</div>
            ) : (
              // The centred 1100px column: 12 x 77 + 11 x 16 = 1100, padded by --page-pad on each side
              <div className="mx-auto w-full max-w-[calc(var(--content-max)+var(--page-pad)*2)] px-[var(--page-pad)] py-[var(--page-pad)]">
                {children}
                <SampleNotice className="mt-10" />
              </div>
            )}
          </main>
        </div>

        <MobileTabBar />
      </div>

      {/* ─── Phone drawer ───────────────────────────────────────────────── */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-[60] md:hidden" role="dialog" aria-modal="true" aria-label="Main menu">
          <div className="absolute inset-0 bg-[var(--scrim)] animate-backdrop-enter" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[19rem] max-w-[85vw] animate-drawer-in flex-col rounded-r-[var(--radius-sheet)] bg-[var(--canvas)] pt-3 shadow-[var(--elev-lg)]">
            <div className="mb-2 flex items-center justify-between px-4">
              <span className="flex items-center gap-2.5">
                <LogoMark size={24} />
                <Wordmark />
              </span>
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close menu" className={roundButton}>
                <X size={20} />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <Sidebar collapsed={false} onNavigate={() => setDrawerOpen(false)} />
            </div>
          </div>
        </div>
      ) : null}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </AppRouteGate>
  );
}
