"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Bell, LogOut, Shield, User, Users } from "lucide-react";
import { ThemeMenuItem } from "@/components/theme/ThemeToggle";
import { Avatar } from "@/components/ui/Avatar";
import { Portal, useAnchored, useLayer, useOutsidePress } from "@/components/ui/Layer";
import { useAuth } from "@/providers/AuthProvider";

const itemClass =
  "pressable flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-md)] px-3 text-left text-sm text-[var(--text)] hover:bg-[var(--hover)]";

/** The account card behind the avatar in the top bar: who is signed in, then a short menu. */
export function AccountMenu() {
  const router = useRouter();
  const { profile, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // The card floats in the top layer, above the page and any open panel, and scrolls on a short screen
  useLayer(open, () => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  });
  useOutsidePress(open, [buttonRef, cardRef], () => setOpen(false));
  useAnchored(open, buttonRef, cardRef, { align: "end", gap: 8, maxHeight: 640 });

  if (!profile) return null;

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Account: ${profile.name}`}
        className="flex h-11 w-11 items-center justify-center rounded-full transition-shadow duration-[var(--t-ui)] hover:ring-4 hover:ring-[var(--hover)]"
      >
        <Avatar name={profile.name} src={profile.avatar_url} size={34} />
      </button>

      {open ? (
        <Portal>
          <div
            ref={cardRef}
            role="dialog"
            aria-label="Account"
            style={{ position: "fixed", top: 0, left: 0 }}
            className="z-[100] w-[min(21rem,calc(100vw-1.5rem))] animate-scale-in overflow-y-auto overscroll-contain rounded-[var(--radius-xl)] bg-[var(--overlay)] p-2 shadow-[var(--elev-lg)]"
          >
            <div className="flex flex-col items-center rounded-[var(--radius-lg)] bg-[var(--surface)] px-4 pb-4 pt-5 text-center">
              <Avatar name={profile.name} src={profile.avatar_url} size={64} />
              <p className="mt-3 text-base font-semibold">{profile.name}</p>
              <p className="text-sm text-[var(--muted)]">
                <span className="tabular">{profile.roll_no}</span>
                {profile.email ? <span className="block truncate text-xs">{profile.email}</span> : null}
              </p>
              <Link
                href={`/profile/${profile.id}?tab=details`}
                onClick={() => setOpen(false)}
                className="pressable mt-3 inline-flex min-h-11 items-center rounded-[var(--radius-control)] border-[4px] border-transparent bg-[var(--ground)] bg-clip-padding px-5 text-sm font-medium text-[var(--accent-ink)] shadow-[inset_0_0_0_1px_var(--control)] hover:bg-[var(--hover)]"
              >
                Manage your profile
              </Link>
            </div>

            <div className="mt-1.5 space-y-0.5">
              <Link href={`/profile/${profile.id}`} onClick={() => setOpen(false)} className={itemClass}>
                <User size={18} className="text-[var(--muted)]" /> Your profile
              </Link>
              <Link href="/people" onClick={() => setOpen(false)} className={itemClass}>
                <Users size={18} className="text-[var(--muted)]" /> People
              </Link>
              <Link href="/notifications" onClick={() => setOpen(false)} className={itemClass}>
                <Bell size={18} className="text-[var(--muted)]" /> Notifications
              </Link>
              {profile.role === "admin" ? (
                <Link href="/admin" onClick={() => setOpen(false)} className={itemClass}>
                  <Shield size={18} className="text-[var(--muted)]" /> Admin
                </Link>
              ) : null}
              <ThemeMenuItem className="rounded-[var(--radius-md)] px-3 text-sm text-[var(--text)] hover:bg-[var(--hover)] [&_svg]:h-[18px] [&_svg]:w-[18px] [&_svg]:text-[var(--muted)]" />
              <button
                type="button"
                onClick={async () => {
                  setOpen(false);
                  await signOut();
                  router.push("/");
                }}
                className={itemClass}
              >
                <LogOut size={18} className="text-[var(--muted)]" /> Sign out
              </button>
            </div>
          </div>
        </Portal>
      ) : null}
    </div>
  );
}
