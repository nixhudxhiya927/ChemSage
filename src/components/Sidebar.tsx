"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, PanelLeftClose, PanelLeftOpen, Shield } from "lucide-react";
import { useState } from "react";
import { isNavItemActive, navGroups, navItems, type NavItem } from "./navItems";
import { LogoMark, Wordmark } from "@/components/brand/Logo";
import { Avatar } from "@/components/ui/Avatar";
import { useAuth } from "@/providers/AuthProvider";
import { cn } from "@/lib/utils";

const COLLAPSE_KEY = "chemsage-sidebar-collapsed";

function NavLink({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const pathname = usePathname();
  const isActive = isNavItemActive(pathname, item.href);

  return (
    <Link
      href={item.href}
      title={collapsed ? item.name : undefined}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "group relative flex h-9 items-center gap-3 rounded-[var(--radius-md)] border text-[0.8125rem] font-medium transition-colors duration-[var(--duration-default)]",
        collapsed ? "justify-center px-0" : "px-3",
        isActive
          ? "border-[var(--border-default)] bg-[var(--bg-raised)] text-[var(--fg-default)] shadow-[var(--elev-sm)]"
          : "border-transparent text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]",
      )}
    >
      {/* The colour band: each module keeps its pigment wherever it appears */}
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-0 top-1/2 h-4 w-[3px] -translate-x-px -translate-y-1/2 rounded-full transition-opacity",
          isActive ? "opacity-100" : "opacity-0",
        )}
        style={{ background: item.color }}
      />
      <item.icon
        size={17}
        strokeWidth={isActive ? 2.2 : 1.9}
        className="shrink-0 transition-colors"
        style={isActive ? { color: item.color } : undefined}
      />
      {!collapsed && <span className="truncate">{item.name}</span>}
    </Link>
  );
}

export function Sidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const { profile, signOut } = useAuth();
  // The shell only renders on the client (after the auth check), so storage is available here
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });

  const toggle = () => {
    setCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        // Not persisted; fine.
      }
      return next;
    });
  };

  const adminActive = pathname.startsWith("/admin");

  return (
    <aside
      className={cn(
        "hidden h-dvh shrink-0 flex-col border-r border-[var(--border-default)] bg-[var(--bg-base)] transition-[width] duration-[var(--duration-medium)] ease-out md:flex",
        collapsed ? "w-[var(--sidebar-compact)]" : "w-[var(--sidebar-width)]",
      )}
    >
      {/* Brand */}
      <div className={cn("flex h-[var(--topbar-h)] shrink-0 items-center border-b border-[var(--border-default)]", collapsed ? "justify-center" : "justify-between pl-4 pr-2")}>
        {!collapsed && (
          <Link href="/dashboard" className="flex items-center gap-2.5 rounded-[var(--radius-md)]" aria-label="ChemSAGE dashboard">
            <LogoMark size={26} />
            <Wordmark />
          </Link>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-faint)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]"
        >
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>

      {/* Modules */}
      <nav aria-label="Workspace" className={cn("flex-1 overflow-y-auto py-3", collapsed ? "px-2.5" : "px-3")}>
        {navGroups.map((group, index) => (
          <div key={group} className={cn(index > 0 && (collapsed ? "mt-2 border-t border-[var(--border-subtle)] pt-2" : "mt-5"))}>
            {!collapsed && <p className="text-overline mb-1.5 px-3 text-[0.625rem] text-[var(--fg-faint)]">{group}</p>}
            <div className="space-y-0.5">
              {navItems.filter((item) => item.group === group).map((item) => (
                <NavLink key={item.key} item={item} collapsed={collapsed} />
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Account */}
      <div className={cn("shrink-0 space-y-1 border-t border-[var(--border-default)] py-3", collapsed ? "px-2.5" : "px-3")}>
        {profile?.role === "admin" ? (
          <Link
            href="/admin"
            title={collapsed ? "Admin panel" : undefined}
            aria-current={adminActive ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-3 rounded-[var(--radius-md)] border text-[0.8125rem] font-medium transition-colors",
              collapsed ? "justify-center px-0" : "px-3",
              adminActive
                ? "border-[var(--border-default)] bg-[var(--bg-raised)] text-[var(--fg-default)] shadow-[var(--elev-sm)]"
                : "border-transparent text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]",
            )}
          >
            <Shield size={17} className="shrink-0" style={{ color: "var(--mod-admin)" }} />
            {!collapsed && "Admin panel"}
          </Link>
        ) : null}

        {profile && (
          <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
            <Link
              href={`/profile/${profile.id}`}
              title={collapsed ? "My profile" : undefined}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2.5 rounded-[var(--radius-md)] transition-colors hover:bg-[var(--bg-subtle)]",
                collapsed ? "justify-center p-1" : "px-2 py-1.5",
              )}
            >
              <Avatar name={profile.name} src={profile.avatar_url} size={32} />
              {!collapsed && (
                <span className="min-w-0">
                  <span className="block truncate text-[0.8125rem] font-semibold leading-tight text-[var(--fg-default)]">{profile.name}</span>
                  <span className="text-mono block truncate text-[0.6875rem] leading-tight text-[var(--fg-faint)]">{profile.roll_no}</span>
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                router.push("/");
              }}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-faint)] transition-colors hover:bg-[var(--error-muted)] hover:text-[var(--error)]"
            >
              <LogOut size={16} />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
