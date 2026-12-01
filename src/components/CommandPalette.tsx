"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CornerDownLeft, LogOut, Moon, Search, Shield, Sun, User, type LucideIcon } from "lucide-react";
import { navItems } from "@/components/navItems";
import { getTheme, setTheme } from "@/lib/theme";
import { useAuth } from "@/providers/AuthProvider";
import { cn } from "@/lib/utils";

interface Command {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  color?: string;
  keywords: string;
  run: () => void | Promise<void>;
}

/**
 * Ctrl/⌘ + K: jump to any module or run a common action from the keyboard.
 * The trigger button lives in the top bar; this component owns the dialog.
 */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { profile, signOut } = useAuth();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const commands = useMemo<Command[]>(() => {
    const go = (href: string) => () => router.push(href);
    const dark = getTheme() === "dark";
    const list: Command[] = navItems.map((item) => ({
      id: item.key,
      label: item.name,
      hint: item.group,
      icon: item.icon,
      color: item.color,
      keywords: `${item.name} ${item.short} ${item.group} ${item.blurb}`,
      run: go(item.href),
    }));

    list.push({ id: "notifications", label: "Notifications", hint: "Account", icon: Bell, keywords: "notifications alerts inbox", run: go("/notifications") });
    if (profile) {
      list.push({ id: "profile", label: "My profile", hint: "Account", icon: User, keywords: "profile account settings me", run: go(`/profile/${profile.id}`) });
    }
    if (profile?.role === "admin") {
      list.push({ id: "admin", label: "Admin panel", hint: "Account", icon: Shield, color: "var(--mod-admin)", keywords: "admin approve users moderation", run: go("/admin") });
    }
    list.push({
      id: "theme",
      label: dark ? "Switch to light theme" : "Switch to dark theme",
      hint: "Appearance",
      icon: dark ? Sun : Moon,
      keywords: "theme dark light mode appearance",
      run: () => setTheme(dark ? "light" : "dark"),
    });
    list.push({
      id: "signout",
      label: "Sign out",
      hint: "Account",
      icon: LogOut,
      keywords: "sign out logout leave",
      run: async () => {
        await signOut();
        router.push("/");
      },
    });
    return list;
    // `open` is a dependency so the theme command's label is fresh each time the palette opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, router, signOut, open]);

  const results = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return commands;
    return commands.filter((command) => terms.every((term) => command.keywords.toLowerCase().includes(term)));
  }, [commands, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCursor(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  if (!open) return null;

  const execute = (command?: Command) => {
    if (!command) return;
    onClose();
    void command.run();
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center bg-[var(--scrim)] px-4 pt-[12vh] backdrop-blur-[2px] animate-backdrop-enter"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-lg animate-scale-in overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-overlay)] shadow-[var(--elev-lg)]"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            setCursor((current) => (results.length ? (current + 1) % results.length : 0));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setCursor((current) => (results.length ? (current - 1 + results.length) % results.length : 0));
          } else if (event.key === "Enter") {
            event.preventDefault();
            execute(results[cursor]);
          }
        }}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border-default)] px-4">
          <Search size={17} className="shrink-0 text-[var(--fg-faint)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Jump to a module or run an action"
            aria-label="Search commands"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-activedescendant={results[cursor] ? `command-${results[cursor].id}` : undefined}
            className="h-12 w-full bg-transparent text-sm text-[var(--fg-default)] outline-none placeholder:text-[var(--fg-faint)]"
          />
          <kbd className="text-mono shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-default)] px-1.5 py-0.5 text-[0.625rem] text-[var(--fg-faint)]">Esc</kbd>
        </div>

        <ul ref={listRef} id="command-palette-list" role="listbox" className="max-h-[52vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <li className="px-3 py-8 text-center text-[0.8125rem] text-[var(--fg-muted)]">Nothing matches “{query}”.</li>
          ) : (
            results.map((command, index) => (
              <li key={command.id} role="presentation">
                <button
                  type="button"
                  id={`command-${command.id}`}
                  role="option"
                  aria-selected={index === cursor}
                  data-index={index}
                  onMouseMove={() => setCursor(index)}
                  onClick={() => execute(command)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-left text-[0.8125rem] font-medium transition-colors",
                    index === cursor ? "bg-[var(--bg-subtle)] text-[var(--fg-default)]" : "text-[var(--fg-muted)]",
                  )}
                >
                  <command.icon size={16} className="shrink-0" style={command.color ? { color: command.color } : undefined} />
                  <span className="min-w-0 flex-1 truncate">{command.label}</span>
                  <span className="text-overline shrink-0 text-[0.625rem] text-[var(--fg-faint)]">{command.hint}</span>
                  {index === cursor ? <CornerDownLeft size={13} className="shrink-0 text-[var(--fg-faint)]" /> : <span className="w-[13px] shrink-0" />}
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
