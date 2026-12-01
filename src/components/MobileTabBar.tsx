"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, LogOut, Menu, Shield, User, X } from "lucide-react";
import { isNavItemActive, navItems, type ModuleKey } from "./navItems";
import { ThemeMenuItem } from "@/components/theme/ThemeToggle";
import { useAuth } from "@/providers/AuthProvider";
import { cn } from "@/lib/utils";

/** The four modules students open most on a phone; everything else lives under More. */
const PRIMARY: ModuleKey[] = ["dashboard", "vault", "schedule", "hub"];

const rowClasses =
  "flex w-full items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-left text-[0.8125rem] font-medium text-[var(--fg-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]";

export function MobileTabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { profile, signOut } = useAuth();
  // The sheet belongs to the page it was opened on, so navigating closes it
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === pathname;
  const setMenuOpen = (open: boolean | ((current: boolean) => boolean)) =>
    setMenuPath((typeof open === "function" ? open(menuOpen) : open) ? pathname : null);

  const primaryItems = PRIMARY.map((key) => navItems.find((item) => item.key === key)!);
  const moreItems = navItems.filter((item) => !PRIMARY.includes(item.key));
  const moreActive =
    moreItems.some((item) => isNavItemActive(pathname, item.href)) ||
    ["/admin", "/profile", "/notifications"].some((prefix) => pathname.startsWith(prefix));

  return (
    <>
      {menuOpen ? (
        <div
          className="fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[2px] animate-backdrop-enter md:hidden"
          onClick={() => setMenuOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More"
            className="absolute inset-x-0 bottom-0 animate-sheet-up rounded-t-[var(--radius-xl)] border-t border-[var(--border-default)] bg-[var(--bg-overlay)] p-3 pb-[calc(env(safe-area-inset-bottom)+12px)] shadow-[var(--elev-lg)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-2">
              <p className="text-overline text-[var(--fg-faint)]">More</p>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-faint)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-0.5">
              {moreItems.map((item) => {
                const isActive = isNavItemActive(pathname, item.href);
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(rowClasses, isActive && "bg-[var(--bg-subtle)] text-[var(--fg-default)]")}
                  >
                    <item.icon size={18} style={{ color: item.color }} />
                    {item.name}
                  </Link>
                );
              })}
            </div>

            <div className="mt-2 space-y-0.5 border-t border-[var(--border-default)] pt-2">
              <Link href="/notifications" className={rowClasses}>
                <Bell size={18} />
                Notifications
              </Link>
              {profile ? (
                <Link href={`/profile/${profile.id}`} className={rowClasses}>
                  <User size={18} />
                  My profile
                </Link>
              ) : null}
              {profile?.role === "admin" ? (
                <Link href="/admin" className={rowClasses}>
                  <Shield size={18} style={{ color: "var(--mod-admin)" }} />
                  Admin panel
                </Link>
              ) : null}
              <ThemeMenuItem className="py-2.5 [&_svg]:h-[18px] [&_svg]:w-[18px]" />
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  router.push("/");
                }}
                className={cn(rowClasses, "text-[var(--error)] hover:bg-[var(--error-muted)] hover:text-[var(--error)]")}
              >
                <LogOut size={18} />
                Sign out
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <nav
        aria-label="Primary"
        className="z-40 shrink-0 border-t border-[var(--border-default)] bg-[var(--bg-raised)] pb-safe md:hidden"
      >
        <div className="grid h-[var(--tabbar-h)] grid-cols-5">
          {primaryItems.map((item) => {
            const isActive = isNavItemActive(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative flex flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium transition-colors",
                  isActive ? "text-[var(--fg-default)]" : "text-[var(--fg-faint)]",
                )}
              >
                {isActive ? (
                  <span aria-hidden="true" className="absolute top-0 h-[3px] w-8 rounded-b-full" style={{ background: item.color }} />
                ) : null}
                <item.icon size={20} strokeWidth={isActive ? 2.2 : 1.8} style={isActive ? { color: item.color } : undefined} />
                <span>{item.short}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMenuOpen((current) => !current)}
            aria-expanded={menuOpen}
            className={cn(
              "relative flex flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium transition-colors",
              menuOpen || moreActive ? "text-[var(--fg-default)]" : "text-[var(--fg-faint)]",
            )}
          >
            {moreActive && !menuOpen ? (
              <span aria-hidden="true" className="absolute top-0 h-[3px] w-8 rounded-b-full bg-[var(--accent)]" />
            ) : null}
            <Menu size={20} strokeWidth={menuOpen || moreActive ? 2.2 : 1.8} />
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
