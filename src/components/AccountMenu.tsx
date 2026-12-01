"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, LogOut, Shield, User } from "lucide-react";
import { ThemeMenuItem } from "@/components/theme/ThemeToggle";
import { Avatar } from "@/components/ui/Avatar";
import { useAuth } from "@/providers/AuthProvider";

const itemClass =
  "flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-left text-sm text-[var(--fg-default)] transition-colors hover:bg-[var(--nav-hover)]";

/** Google-style account card behind the avatar in the top bar. */
export function AccountMenu() {
  const router = useRouter();
  const { profile, signOut } = useAuth();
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

  if (!profile) return null;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Account: ${profile.name}`}
        className="flex h-10 w-10 items-center justify-center rounded-full transition-shadow hover:ring-4 hover:ring-[var(--nav-hover)]"
      >
        <Avatar name={profile.name} src={profile.avatar_url} size={34} />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Account"
          className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-1.5rem))] animate-scale-in rounded-[var(--radius-2xl)] bg-[var(--bg-overlay)] p-3 shadow-[var(--elev-lg)]"
        >
          <div className="flex flex-col items-center rounded-[var(--radius-xl)] bg-[var(--bg-canvas)] px-4 pb-5 pt-6 text-center">
            <Avatar name={profile.name} src={profile.avatar_url} size={64} />
            <p className="font-display mt-3 text-lg font-semibold">Hi, {profile.name.split(" ")[0]}</p>
            <p className="text-sm text-[var(--fg-muted)]">{profile.roll_no}</p>
            <Link
              href={`/profile/${profile.id}`}
              onClick={() => setOpen(false)}
              className="mt-4 rounded-full border border-[var(--border-strong)] px-5 py-2 text-sm font-medium transition-colors hover:bg-[var(--nav-hover)]"
            >
              Manage your profile
            </Link>
          </div>

          <div className="mt-2 space-y-0.5">
            <Link href={`/profile/${profile.id}`} onClick={() => setOpen(false)} className={itemClass}>
              <User size={18} className="text-[var(--fg-muted)]" /> Your profile
            </Link>
            <Link href="/notifications" onClick={() => setOpen(false)} className={itemClass}>
              <Bell size={18} className="text-[var(--fg-muted)]" /> Notifications
            </Link>
            {profile.role === "admin" ? (
              <Link href="/admin" onClick={() => setOpen(false)} className={itemClass}>
                <Shield size={18} className="text-[var(--fg-muted)]" /> Admin
              </Link>
            ) : null}
            <ThemeMenuItem className="text-sm text-[var(--fg-default)] hover:bg-[var(--nav-hover)] [&_svg]:h-[18px] [&_svg]:w-[18px] [&_svg]:text-[var(--fg-muted)]" />
            <button
              type="button"
              onClick={async () => {
                setOpen(false);
                await signOut();
                router.push("/");
              }}
              className={itemClass}
            >
              <LogOut size={18} className="text-[var(--fg-muted)]" /> Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
