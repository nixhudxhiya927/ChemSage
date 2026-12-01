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

const rowBase =
  "flex h-10 items-center gap-3 rounded-[var(--radius-md)] text-[0.9375rem] transition-colors duration-[var(--duration-default)]";

function NavLink({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const pathname = usePathname();
  const isActive = isNavItemActive(pathname, item.href);

  return (
    <Link
      href={item.href}
      title={collapsed ? item.name : undefined}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        rowBase,
        collapsed ? "justify-center" : "px-3",
        isActive
          ? "bg-[var(--bg-subtle)] font-medium text-[var(--fg-default)]"
          : "text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]",
      )}
    >
      <item.icon size={18} strokeWidth={isActive ? 2.1 : 1.7} className="shrink-0" />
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
      <div className={cn("flex h-[var(--topbar-h)] shrink-0 items-center", collapsed ? "justify-center" : "justify-between pl-5 pr-3")}>
        {!collapsed && (
          <Link href="/dashboard" className="flex items-center gap-2.5 rounded-[var(--radius-md)]" aria-label="ChemSAGE dashboard">
            <LogoMark size={24} />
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
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>

      {/* Groups are separated by space alone */}
      <nav aria-label="Workspace" className={cn("flex-1 overflow-y-auto pb-4 pt-4", collapsed ? "px-3" : "px-4")}>
        {navGroups.map((group, index) => (
          <ul key={group} aria-label={group} className={cn("space-y-1", index > 0 && "mt-6")}>
            {navItems.filter((item) => item.group === group).map((item) => (
              <li key={item.key}>
                <NavLink item={item} collapsed={collapsed} />
              </li>
            ))}
          </ul>
        ))}
      </nav>

      <div className={cn("shrink-0 space-y-1 border-t border-[var(--border-default)] py-4", collapsed ? "px-3" : "px-4")}>
        {profile?.role === "admin" ? (
          <Link
            href="/admin"
            title={collapsed ? "Admin" : undefined}
            aria-current={adminActive ? "page" : undefined}
            className={cn(
              rowBase,
              collapsed ? "justify-center" : "px-3",
              adminActive
                ? "bg-[var(--bg-subtle)] font-medium text-[var(--fg-default)]"
                : "text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]",
            )}
          >
            <Shield size={18} strokeWidth={adminActive ? 2.1 : 1.7} className="shrink-0" />
            {!collapsed && "Admin"}
          </Link>
        ) : null}

        {profile && (
          <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
            <Link
              href={`/profile/${profile.id}`}
              title={collapsed ? "Your profile" : undefined}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-3 rounded-[var(--radius-md)] transition-colors hover:bg-[var(--bg-subtle)]",
                collapsed ? "justify-center p-1" : "px-2 py-2",
              )}
            >
              <Avatar name={profile.name} src={profile.avatar_url} size={32} />
              {!collapsed && (
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium leading-tight text-[var(--fg-default)]">{profile.name}</span>
                  <span className="block truncate text-[0.8125rem] leading-tight text-[var(--fg-faint)]">{profile.roll_no}</span>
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
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-faint)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]"
            >
              <LogOut size={17} />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
