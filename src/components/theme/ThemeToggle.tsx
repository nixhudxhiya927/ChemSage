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
        "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-transparent bg-clip-padding text-[var(--muted)] transition-colors duration-[var(--t-ui)] hover:bg-[var(--hover)] hover:text-[var(--text)]",
        className,
      )}
    >
      {/* Both icons render; CSS picks one, so server and client markup match */}
      <Sun size={18} className="hidden dark:block" />
      <Moon size={18} className="block dark:hidden" />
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
        "flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-control)] px-4 text-left text-sm text-[var(--muted)] transition-colors duration-[var(--t-ui)] hover:bg-[var(--hover)] hover:text-[var(--text)]",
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
