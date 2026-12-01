"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CalendarPlus, FolderUp, ListPlus, MessageSquarePlus, Plus, Shield, UserPlus, type LucideIcon } from "lucide-react";
import { isNavItemActive, navGroups, navItems, type NavItem } from "./navItems";
import { requestNew } from "@/lib/intent";
import { useAuth } from "@/providers/AuthProvider";
import { cn } from "@/lib/utils";

const NEW_ACTIONS: Array<{ label: string; href: string; icon: LucideIcon }> = [
  { label: "Upload notes", href: "/vault", icon: FolderUp },
  { label: "Add a task", href: "/tasks", icon: ListPlus },
  { label: "Add a class", href: "/schedule", icon: CalendarPlus },
  { label: "New message", href: "/hub", icon: MessageSquarePlus },
  { label: "Create a circle", href: "/groups", icon: UserPlus },
];

/**
 * Google-style navigation. Expanded, it is a drawer of pill-shaped rows;
 * collapsed, it becomes a rail of icons with short labels underneath.
 */
export function Sidebar({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { profile } = useAuth();

  return (
    <nav aria-label="Workspace" className={cn("flex h-full flex-col overflow-y-auto pb-4", collapsed ? "w-20 items-center px-2" : "w-64 px-3")}>
      <NewButton collapsed={collapsed} onNavigate={onNavigate} />

      <div className={cn("mt-4 w-full", collapsed ? "space-y-3" : "")}>
        {navGroups.map((group, index) => (
          <ul key={group} aria-label={group} className={cn(collapsed ? "space-y-3" : "space-y-0.5", !collapsed && index > 0 && "mt-4")}>
            {navItems
              .filter((item) => item.group === group)
              .map((item) => (
                <li key={item.key}>
                  <NavRow item={item} active={isNavItemActive(pathname, item.href)} collapsed={collapsed} onNavigate={onNavigate} />
                </li>
              ))}
          </ul>
        ))}

        {profile?.role === "admin" ? (
          <ul className={cn(collapsed ? "mt-3" : "mt-4")}>
            <li>
              <NavRow
                item={{ key: "dashboard", name: "Admin", short: "Admin", href: "/admin", icon: Shield, color: "", group: "Workspace", blurb: "" }}
                active={pathname.startsWith("/admin")}
                collapsed={collapsed}
                onNavigate={onNavigate}
              />
            </li>
          </ul>
        ) : null}
      </div>
    </nav>
  );
}

function NavRow({ item, active, collapsed, onNavigate }: { item: NavItem; active: boolean; collapsed: boolean; onNavigate?: () => void }) {
  if (collapsed) {
    // Rail: the active pill sits behind the icon, the label sits underneath
    return (
      <Link href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined} className="group flex flex-col items-center gap-1">
        <span
          className={cn(
            "flex h-8 w-14 items-center justify-center rounded-full transition-colors",
            active ? "bg-[var(--nav-active)] text-[var(--fg-default)]" : "text-[var(--fg-muted)] group-hover:bg-[var(--nav-hover)] group-hover:text-[var(--fg-default)]",
          )}
        >
          <item.icon size={20} strokeWidth={active ? 2.3 : 1.8} />
        </span>
        <span className={cn("text-xs", active ? "font-semibold text-[var(--fg-default)]" : "text-[var(--fg-muted)]")}>{item.short}</span>
      </Link>
    );
  }

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-11 items-center gap-4 rounded-full px-4 text-[0.9375rem] transition-colors",
        active
          ? "bg-[var(--nav-active)] font-semibold text-[var(--fg-default)]"
          : "text-[var(--fg-muted)] hover:bg-[var(--nav-hover)] hover:text-[var(--fg-default)]",
      )}
    >
      <item.icon size={20} strokeWidth={active ? 2.3 : 1.8} className="shrink-0" />
      <span className="truncate">{item.name}</span>
    </Link>
  );
}

/** Drive-style "New" button: one place to start anything. */
function NewButton({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={cn("relative pt-1", collapsed ? "" : "px-1")}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="New"
        className={cn(
          "flex items-center gap-3 rounded-[16px] bg-[var(--bg-sheet)] font-medium text-[var(--fg-default)] shadow-[0_1px_2px_rgba(0,0,0,0.12),0_2px_6px_rgba(0,0,0,0.08)] transition-shadow hover:shadow-[0_2px_4px_rgba(0,0,0,0.14),0_6px_14px_rgba(0,0,0,0.12)] dark:shadow-none dark:ring-1 dark:ring-[var(--border-strong)]",
          collapsed ? "h-14 w-14 justify-center" : "h-14 pl-5 pr-7 text-[0.9375rem]",
        )}
      >
        <Plus size={22} strokeWidth={2} />
        {!collapsed && "New"}
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute left-0 top-full z-50 mt-2 w-60 animate-scale-in rounded-[var(--radius-lg)] bg-[var(--bg-overlay)] py-2 shadow-[var(--elev-lg)]"
        >
          {NEW_ACTIONS.map((action) => (
            <button
              key={action.href}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onNavigate?.();
                requestNew(action.href, router.push);
              }}
              className="flex w-full items-center gap-4 px-5 py-3 text-left text-[0.9375rem] text-[var(--fg-default)] transition-colors hover:bg-[var(--nav-hover)]"
            >
              <action.icon size={19} className="text-[var(--fg-muted)]" />
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
