"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CornerDownLeft, FileText, FolderOpen, LogOut, Moon, Search, Shield, Sun, User, type LucideIcon } from "lucide-react";
import { navItems } from "@/components/navItems";
import { Avatar } from "@/components/ui/Avatar";
import { getTheme, setTheme } from "@/lib/theme";
import { supabase } from "@/lib/supabase";
import { searchPattern } from "@/lib/library";
import { useAuth } from "@/providers/AuthProvider";
import { cn } from "@/lib/utils";
import { Portal, useLayer, useScrollLock } from "@/components/ui/Layer";

interface Command {
  id: string;
  label: string;
  hint: string;
  icon?: LucideIcon;
  person?: { name: string; avatar_url?: string | null };
  keywords: string;
  run: () => void | Promise<void>;
}

/**
 * Ctrl/⌘ + K, or the search field in the top bar. Typing searches the past papers, the
 * Resource Vault and the people directory at once; with nothing typed it lists the sections
 * and account actions.
 */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { profile, signOut } = useAuth();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [found, setFound] = useState<Command[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const commands = useMemo<Command[]>(() => {
    const go = (href: string) => () => router.push(href);
    const dark = getTheme() === "dark";
    const list: Command[] = navItems.map((item) => ({
      id: item.key,
      label: item.name,
      hint: "Go to",
      icon: item.icon,
      keywords: `${item.name} ${item.short} ${item.blurb}`,
      run: go(item.href),
    }));
    list.push({ id: "notifications", label: "Notifications", hint: "Go to", icon: Bell, keywords: "notifications alerts inbox", run: go("/notifications") });
    if (profile) {
      list.push({ id: "profile", label: "Your profile", hint: "Account", icon: User, keywords: "profile account settings me phone", run: go(`/profile/${profile.id}`) });
    }
    if (profile?.role === "admin") {
      list.push({ id: "admin", label: "Admin", hint: "Manage", icon: Shield, keywords: "admin approve users moderation courses", run: go("/admin") });
    }
    list.push({
      id: "theme",
      label: dark ? "Switch to light appearance" : "Switch to dark appearance",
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

  // Live search across papers, notes and people, a moment after typing stops
  useEffect(() => {
    const text = query.trim();
    if (!open || text.length < 2 || profile?.status !== "active") {
      setFound([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      const pattern = searchPattern(text);
      const [papers, notes, people] = await Promise.all([
        supabase.from("exam_papers").select("id, title, exam_type, year, course_code").ilike("search", pattern).order("year", { ascending: false }).limit(5),
        supabase.from("resources").select("id, title, category, course_code").ilike("search", pattern).order("created_at", { ascending: false }).limit(5),
        supabase.from("profiles").select("id, name, roll_no, avatar_url").eq("status", "active").or(`name.ilike.${pattern},roll_no.ilike.${pattern}`).limit(5),
      ]);
      if (!alive) return;
      const next: Command[] = [];
      for (const paper of (papers.data ?? []) as Array<{ id: string; title: string; exam_type: string; year: number; course_code: string | null }>) {
        next.push({
          id: `paper-${paper.id}`,
          label: `${paper.course_code ? `${paper.course_code} ` : ""}${paper.exam_type} ${paper.year}`,
          hint: "Past paper",
          icon: FileText,
          keywords: "",
          run: () => router.push(`/papers?open=${paper.id}`),
        });
      }
      for (const note of (notes.data ?? []) as Array<{ id: string; title: string; category: string; course_code: string | null }>) {
        next.push({
          id: `note-${note.id}`,
          label: note.title,
          hint: note.course_code ? `Vault, ${note.course_code}` : "Vault",
          icon: FolderOpen,
          keywords: "",
          run: () => router.push(`/vault?open=${note.id}`),
        });
      }
      for (const person of (people.data ?? []) as Array<{ id: string; name: string; roll_no: string; avatar_url: string | null }>) {
        next.push({
          id: `person-${person.id}`,
          label: person.name,
          hint: person.roll_no,
          person,
          keywords: "",
          run: () => router.push(`/profile/${person.id}`),
        });
      }
      setFound(next);
      setSearching(false);
    }, 180);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [open, query, profile?.status, router]);

  const results = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const matching = terms.length ? commands.filter((command) => terms.every((term) => command.keywords.toLowerCase().includes(term))) : commands;
    return [...found, ...matching];
  }, [commands, found, query]);

  useLayer(open, onClose);
  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCursor(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    setCursor(0);
  }, [query, found.length]);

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
    <Portal>
      <div
        className="fixed inset-0 z-[80] flex items-start justify-center bg-[var(--scrim)] px-4 pt-[10vh] animate-backdrop-enter"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Search"
          className="w-full max-w-xl animate-scale-in overflow-hidden rounded-[var(--radius-xl)] bg-[var(--overlay)] shadow-[var(--elev-lg)]"
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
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
          <div className="flex items-center gap-3 border-b border-[var(--border)] px-5">
            <Search size={18} className="shrink-0 text-[var(--muted)]" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search papers, notes and people"
              aria-label="Search"
              role="combobox"
              aria-expanded="true"
              aria-controls="command-palette-list"
              aria-activedescendant={results[cursor] ? `command-${results[cursor].id}` : undefined}
              className="h-14 w-full bg-transparent text-base text-[var(--text)] outline-none placeholder:text-[var(--faint)]"
            />
            {searching ? <span className="animate-spinner h-4 w-4 shrink-0 rounded-full border-2 border-[var(--control)] border-t-[var(--accent)]" aria-hidden="true" /> : null}
            <kbd className="shrink-0 rounded-[var(--radius-xs)] bg-[var(--surface)] px-1.5 py-0.5 text-[11px] text-[var(--muted)]">Esc</kbd>
          </div>

          <ul ref={listRef} id="command-palette-list" role="listbox" className="max-h-[56vh] overflow-y-auto p-2">
            {results.length === 0 ? (
              <li className="px-3 py-10 text-center text-sm text-[var(--muted)]">{searching ? "Searching…" : `Nothing matches “${query}”.`}</li>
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
                      "flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-md)] px-3 text-left text-sm transition-colors duration-[var(--t-press)]",
                      index === cursor ? "bg-[var(--active)] text-[var(--text)]" : "text-[var(--text)]",
                    )}
                  >
                    {command.person ? (
                      <Avatar name={command.person.name} src={command.person.avatar_url} size={24} />
                    ) : command.icon ? (
                      <command.icon size={18} strokeWidth={1.8} className={cn("shrink-0", index === cursor ? "text-[var(--active-ink)]" : "text-[var(--muted)]")} />
                    ) : null}
                    <span className="min-w-0 flex-1 truncate">{command.label}</span>
                    <span className="shrink-0 text-xs text-[var(--muted)]">{command.hint}</span>
                    {index === cursor ? <CornerDownLeft size={13} className="shrink-0 text-[var(--muted)]" /> : <span className="w-[13px] shrink-0" />}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </Portal>
  );
}
