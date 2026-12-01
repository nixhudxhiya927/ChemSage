"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { getTheme, setTheme, subscribeTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore<Theme>(subscribeTheme, getTheme, () => "light");
  return [theme, setTheme];
}

/** Icon button that flips between the light and dark themes. */
export function ThemeToggle({ className }: { className?: string }) {
  const [theme, set] = useTheme();
  const next = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => set(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--fg-muted)] transition-colors hover:bg-[var(--nav-hover)] hover:text-[var(--fg-default)]",
        className,
      )}
    >
      {/* Both icons render; CSS picks one, so server and client markup match */}
      <Sun size={19} className="hidden dark:block" />
      <Moon size={19} className="block dark:hidden" />
    </button>
  );
}

/** Full-width row variant for menus. */
export function ThemeMenuItem({ className }: { className?: string }) {
  const [theme, set] = useTheme();
  const next = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => set(next)}
      className={cn(
        "flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-left text-[0.8125rem] font-medium text-[var(--fg-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]",
        className,
      )}
    >
      <Sun size={16} className="hidden shrink-0 dark:block" />
      <Moon size={16} className="block shrink-0 dark:hidden" />
      <span className="dark:hidden">Dark theme</span>
      <span className="hidden dark:inline">Light theme</span>
    </button>
  );
}
