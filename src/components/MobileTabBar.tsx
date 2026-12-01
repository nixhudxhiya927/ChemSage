"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isNavItemActive, navItems, type ModuleKey } from "./navItems";
import { cn } from "@/lib/utils";

/** The modules students open most on a phone. The rest live in the menu drawer. */
const PRIMARY: ModuleKey[] = ["dashboard", "vault", "schedule", "tasks", "hub"];

/** Material-style bottom navigation: the active icon sits in a pill. */
export function MobileTabBar() {
  const pathname = usePathname();
  const items = PRIMARY.map((key) => navItems.find((item) => item.key === key)!);

  return (
    <nav aria-label="Primary" className="z-40 shrink-0 bg-[var(--bg-canvas)] pb-safe md:hidden">
      <div className="grid h-[var(--tabbar-h)] grid-cols-5">
        {items.map((item) => {
          const active = isNavItemActive(pathname, item.href);
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className="flex flex-col items-center justify-center gap-1"
            >
              <span
                className={cn(
                  "flex h-8 w-16 items-center justify-center rounded-full transition-colors",
                  active ? "bg-[var(--nav-active)] text-[var(--fg-default)]" : "text-[var(--fg-muted)]",
                )}
              >
                <item.icon size={21} strokeWidth={active ? 2.3 : 1.7} />
              </span>
              <span className={cn("text-xs", active ? "font-semibold text-[var(--fg-default)]" : "text-[var(--fg-muted)]")}>{item.short}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
