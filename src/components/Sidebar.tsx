"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CalendarPlus, FilePlus2, FolderUp, Plus, Shield, type LucideIcon } from "lucide-react";
import { isNavItemActive, navItems, type NavItem } from "./navItems";
import { Portal, layerRoot, useAnchored, useLayer, useOutsidePress } from "@/components/ui/Layer";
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

/** The small bar at the left edge of the page you are on, as chat apps mark the open channel. */
const MARKER = "before:absolute before:left-0 before:w-1 before:rounded-r-full before:bg-[var(--text)] before:content-['']";

function NavRow({ item, active, collapsed, onNavigate }: { item: NavItem; active: boolean; collapsed: boolean; onNavigate?: () => void }) {
  if (collapsed) {
    return (
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn("group relative flex min-h-11 w-16 flex-col items-center gap-1 py-1", active && MARKER, active && "before:top-3 before:h-4")}
      >
        <span
          className={cn(
            "flex h-8 w-14 items-center justify-center rounded-[var(--radius-control)] transition-colors duration-[var(--t-hover)]",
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
        "pressable relative flex h-10 items-center gap-3.5 rounded-[var(--radius-control)] px-4 text-sm",
        active ? cn("bg-[var(--active)] font-semibold text-[var(--active-ink)]", MARKER, "before:top-2.5 before:h-5") : "text-[var(--text)] hover:bg-[var(--hover)]",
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
  const [root, setRoot] = useState<Element | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // The menu floats in the top layer: the sidebar scrolls, so a menu inside it would be clipped
  useLayer(open, () => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  });
  useOutsidePress(open, [wrapRef, menuRef], () => setOpen(false));
  useAnchored(open, buttonRef, menuRef, { gap: 8 });

  return (
    <div ref={wrapRef} className={cn("relative pt-1", collapsed ? "" : "px-1")}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          if (!open) setRoot(layerRoot(wrapRef.current));
          setOpen((value) => !value);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="New"
        className={cn(
          "pressable flex items-center gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] font-semibold text-[var(--text)] hover:bg-[var(--hover)]",
          collapsed ? "h-12 w-12 justify-center" : "h-12 pl-4 pr-6 text-sm",
        )}
      >
        <Plus size={22} strokeWidth={2} className="text-[var(--accent)]" />
        {!collapsed && "New"}
      </button>

      {open ? (
        <Portal container={root}>
          <div
            ref={menuRef}
            role="menu"
            aria-label="New"
            style={{ position: "fixed", top: 0, left: 0 }}
            className="z-[100] w-72 max-w-[calc(100vw-1rem)] animate-scale-in overflow-y-auto overscroll-contain rounded-[var(--radius-lg)] bg-[var(--overlay)] py-2 shadow-[var(--elev-lg)]"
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
        </Portal>
      ) : null}
    </div>
  );
}
