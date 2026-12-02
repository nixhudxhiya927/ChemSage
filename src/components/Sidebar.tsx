"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CalendarPlus, FolderUp, ListPlus, MessageSquarePlus, Plus, Shield, UserPlus, type LucideIcon } from "lucide-react";
import { isNavItemActive, navGroups, navItems, type NavItem } from "./navItems";
import { requestNew } from "@/lib/intent";
import { useAuth } from "@/providers/AuthProvider";
import { useNavCounts } from "@/lib/navCounts";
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
  const counts = useNavCounts();

  return (
    <nav aria-label="Workspace" className={cn("flex h-full flex-col overflow-y-auto pb-4", collapsed ? "w-[var(--sidebar-compact)] items-center px-1" : "w-[var(--sidebar-width)] px-3")}>
      <NewButton collapsed={collapsed} onNavigate={onNavigate} />

      {!collapsed ? <p className="mt-3 px-4 text-xs text-[var(--muted)]">IIT Madras Chemistry, Batch 2025</p> : null}

      <div className={cn("mt-3 w-full", collapsed ? "space-y-1" : "")}>
        {navGroups.map((group, index) => (
          <ul key={group} aria-label={group} className={cn(collapsed ? "space-y-1" : "", !collapsed && index > 0 && "mt-3")}>
            {navItems
              .filter((item) => item.group === group)
              .map((item) => (
                <li key={item.key}>
                  <NavRow
                    item={item.key === "hub" && counts.unread ? { ...item, count: counts.unread } : item}
                    active={isNavItemActive(pathname, item.href)}
                    collapsed={collapsed}
                    onNavigate={onNavigate}
                  />
                </li>
              ))}
          </ul>
        ))}

        {profile?.role === "admin" ? (
          <ul className={cn(collapsed ? "mt-1" : "mt-3")}>
            <li>
              <NavRow
                item={{ key: "dashboard", name: "Admin", short: "Admin", href: "/admin", icon: Shield, color: "", group: "Workspace", blurb: "", count: counts.waiting || undefined }}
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
      <Link href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined} className="group flex min-h-11 w-16 flex-col items-center gap-0.5 py-1">
        <span
          className={cn(
            "flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-[var(--t-ui)]",
            active ? "bg-[var(--active)] text-[var(--text)]" : "text-[var(--muted)] group-hover:bg-[var(--hover)] group-hover:text-[var(--text)]",
          )}
        >
          <item.icon size={18} strokeWidth={1.5} />
        </span>
        <span className={cn("text-xs", active ? "font-medium text-[var(--text)]" : "text-[var(--muted)]")}>{item.short}</span>
      </Link>
    );
  }

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-11 items-center gap-3 rounded-full border-y-4 border-transparent bg-clip-padding px-3 text-sm transition-colors duration-[var(--t-ui)]",
        active
          ? "bg-[var(--active)] font-medium text-[var(--text)]"
          : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]",
      )}
    >
      <item.icon size={16} strokeWidth={1.5} className="shrink-0" />
      <span className="min-w-0 flex-1 truncate">{item.name}</span>
      {item.count ? <span className="tabular text-xs text-[var(--muted)]">{item.count}</span> : null}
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
          "flex items-center gap-3 rounded-full bg-[var(--ground)] font-medium text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)] transition-[background-color,box-shadow,transform] duration-[var(--t-ui)] ease-[var(--ease-out)] hover:bg-[var(--hover)] hover:shadow-[inset_0_0_0_1px_var(--control-strong)] active:scale-[0.985]",
          collapsed ? "h-14 w-14 justify-center" : "h-14 pl-5 pr-7 text-sm",
        )}
      >
        <Plus size={20} strokeWidth={1.75} />
        {!collapsed && "New"}
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute left-0 top-full z-50 mt-2 w-60 origin-top-left animate-scale-in rounded-[var(--radius-lg)] bg-[var(--overlay)] py-2 shadow-[var(--elev-lg)]"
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
              className="flex min-h-11 w-full items-center gap-3 px-5 text-left text-sm text-[var(--text)] transition-colors duration-[var(--t-ui)] hover:bg-[var(--hover)]"
            >
              <action.icon size={16} strokeWidth={1.5} className="text-[var(--muted)]" />
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
