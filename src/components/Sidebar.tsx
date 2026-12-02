"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CalendarPlus, FilePlus2, FolderUp, Plus, Shield, type LucideIcon } from "lucide-react";
import { isNavItemActive, navItems, type NavItem } from "./navItems";
import { requestNew } from "@/lib/intent";
import { useAuth } from "@/providers/AuthProvider";
import { useNavCounts } from "@/lib/navCounts";
import { cn } from "@/lib/utils";

const NEW_ACTIONS: Array<{ label: string; hint: string; href: string; icon: LucideIcon }> = [
  { label: "Contribute a past paper", hint: "PDF or photo of the paper", href: "/papers", icon: FilePlus2 },
  { label: "Upload notes", hint: "Notes, lab manuals, references", href: "/vault", icon: FolderUp },
  { label: "Add a class", hint: "To the batch timetable", href: "/schedule", icon: CalendarPlus },
];

/**
 * Drive-style navigation: the New button, then one row per section. Collapsed, it becomes
 * a rail of icons with short labels underneath.
 */
export function Sidebar({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { profile } = useAuth();
  const counts = useNavCounts();

  const adminItem: NavItem = { key: "dashboard", name: "Admin", short: "Admin", href: "/admin", icon: Shield, blurb: "", count: counts.waiting || undefined };

  return (
    <nav aria-label="Workspace" className={cn("flex h-full flex-col overflow-y-auto pb-4", collapsed ? "w-[var(--sidebar-compact)] items-center px-1" : "w-[var(--sidebar-width)] px-3")}>
      <NewButton collapsed={collapsed} onNavigate={onNavigate} />

      <ul className={cn("mt-4 w-full", collapsed ? "space-y-1" : "space-y-0.5")}>
        {navItems.map((item) => (
          <li key={item.key}>
            <NavRow item={item} active={isNavItemActive(pathname, item.href)} collapsed={collapsed} onNavigate={onNavigate} />
          </li>
        ))}
      </ul>

      {profile?.role === "admin" ? (
        <>
          {!collapsed ? <p className="mt-6 px-4 pb-1 text-xs font-medium text-[var(--muted)]">Manage</p> : <span className="my-2 h-px w-8 bg-[var(--border)]" />}
          <ul className="w-full">
            <li>
              <NavRow item={adminItem} active={pathname.startsWith("/admin")} collapsed={collapsed} onNavigate={onNavigate} />
            </li>
          </ul>
        </>
      ) : null}

      {!collapsed ? (
        <p className="mt-auto px-4 pt-6 text-xs leading-relaxed text-[var(--faint)]">
          Department of Chemistry
          <br />
          IIT Madras
        </p>
      ) : null}
    </nav>
  );
}

function NavRow({ item, active, collapsed, onNavigate }: { item: NavItem; active: boolean; collapsed: boolean; onNavigate?: () => void }) {
  if (collapsed) {
    return (
      <Link href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined} className="group flex min-h-11 w-16 flex-col items-center gap-1 py-1">
        <span
          className={cn(
            "flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-[var(--t-hover)]",
            active ? "bg-[var(--active)] text-[var(--active-ink)]" : "text-[var(--muted)] group-hover:bg-[var(--hover)] group-hover:text-[var(--text)]",
          )}
        >
          <item.icon size={19} strokeWidth={active ? 2.1 : 1.7} />
        </span>
        <span className={cn("text-[11px] leading-none", active ? "font-semibold text-[var(--text)]" : "text-[var(--muted)]")}>{item.short}</span>
      </Link>
    );
  }

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "pressable flex h-10 items-center gap-3.5 rounded-full px-4 text-sm",
        active ? "bg-[var(--active)] font-semibold text-[var(--active-ink)]" : "text-[var(--text)] hover:bg-[var(--hover)]",
      )}
    >
      <item.icon size={19} strokeWidth={active ? 2.1 : 1.7} className={cn("shrink-0", !active && "text-[var(--muted)]")} />
      <span className="min-w-0 flex-1 truncate">{item.name}</span>
      {item.count ? <span className="pill accent tabular">{item.count}</span> : null}
    </Link>
  );
}

/** Drive-style "New" button: one place to start a contribution. */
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
          "pressable flex items-center gap-3 rounded-[var(--radius-lg)] bg-[var(--ground)] font-semibold text-[var(--text)] shadow-[var(--elev-md)] hover:bg-[var(--panel-hover)]",
          collapsed ? "h-14 w-14 justify-center" : "h-14 pl-4 pr-6 text-sm",
        )}
      >
        <Plus size={22} strokeWidth={2} className="text-[var(--accent)]" />
        {!collapsed && "New"}
      </button>

      {open ? (
        <div role="menu" className="absolute left-0 top-full z-50 mt-2 w-72 origin-top-left animate-scale-in rounded-[var(--radius-lg)] bg-[var(--overlay)] py-2 shadow-[var(--elev-lg)]">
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
              className="flex min-h-12 w-full items-center gap-3.5 px-4 py-2 text-left transition-colors duration-[var(--t-hover)] hover:bg-[var(--hover)]"
            >
              <action.icon size={19} strokeWidth={1.7} className="shrink-0 text-[var(--muted)]" />
              <span className="min-w-0">
                <span className="block text-sm text-[var(--text)]">{action.label}</span>
                <span className="block text-xs text-[var(--muted)]">{action.hint}</span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
