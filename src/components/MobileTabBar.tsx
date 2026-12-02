"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isNavItemActive, navItems } from "./navItems";
import { cn } from "@/lib/utils";

/** iOS-style bottom tab bar: every section, the active one in the accent. */
export function MobileTabBar() {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary" className="z-40 shrink-0 border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--ground)_88%,transparent)] pb-safe backdrop-blur-xl md:hidden">
      <div className="grid h-[var(--tabbar-h)] grid-cols-5">
        {navItems.map((item) => {
          const active = isNavItemActive(pathname, item.href);
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn("pressable flex flex-col items-center justify-center gap-1", active ? "text-[var(--accent)]" : "text-[var(--muted)]")}
            >
              <item.icon size={22} strokeWidth={active ? 2.2 : 1.7} />
              <span className={cn("text-[11px] leading-none", active && "font-semibold")}>{item.short}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
