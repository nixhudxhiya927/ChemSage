"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FlaskConical, Search } from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { MobileTabBar } from "@/components/MobileTabBar";
import { CommandPalette } from "@/components/CommandPalette";
import { AppRouteGate } from "@/components/auth/RouteGate";
import { LogoMark, Wordmark } from "@/components/brand/Logo";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Avatar } from "@/components/ui/Avatar";
import { isDemoMode } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const [paletteOpen, setPaletteOpen] = useState(false);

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

  return (
    <AppRouteGate>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:rounded-[var(--radius-md)] focus:bg-[var(--accent)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--accent-fg)]"
      >
        Skip to content
      </a>

      <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-base)] text-[var(--fg-default)]">
        <Sidebar />

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top bar */}
          <header className="z-40 flex h-[var(--topbar-h)] shrink-0 items-center gap-2 border-b border-[var(--border-default)] bg-[var(--bg-base)] px-3 md:px-[var(--page-pad)]">
            <Link href="/dashboard" className="mr-auto flex items-center gap-2 md:hidden" aria-label="ChemSAGE dashboard">
              <LogoMark size={24} />
              <Wordmark className="text-[1.0625rem]" />
            </Link>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="mr-auto hidden h-9 w-full max-w-xs items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-raised)] px-3 text-left text-[0.8125rem] text-[var(--fg-faint)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg-muted)] md:flex"
            >
              <Search size={15} className="shrink-0" />
              <span className="flex-1 truncate">Jump to…</span>
              <kbd className="text-mono rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-base)] px-1.5 py-px text-[0.625rem]">Ctrl K</kbd>
            </button>

            {isDemoMode ? (
              <span
                title="No Supabase project is configured, so you are browsing sample data. Changes disappear on reload."
                className="hidden items-center gap-1.5 rounded-[var(--radius-full)] border border-[var(--warning-border)] bg-[var(--warning-muted)] px-2.5 py-1 text-[0.6875rem] font-semibold text-[var(--warning)] sm:inline-flex"
              >
                <FlaskConical size={12} />
                Demo data
              </span>
            ) : null}

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search"
              className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)] md:hidden"
            >
              <Search size={18} />
            </button>
            <ThemeToggle className="hidden md:flex" />
            <NotificationBell />
            {profile ? (
              <Link href={`/profile/${profile.id}`} aria-label="My profile" className="ml-1 rounded-full md:hidden">
                <Avatar name={profile.name} src={profile.avatar_url} size={30} />
              </Link>
            ) : null}
          </header>

          {/* Page */}
          <main id="main" tabIndex={-1} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden outline-none">
            <div className="mx-auto w-full max-w-[var(--content-max)] px-[var(--page-pad)] py-[var(--page-pad)]">{children}</div>
          </main>

          <MobileTabBar />
        </div>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </AppRouteGate>
  );
}
