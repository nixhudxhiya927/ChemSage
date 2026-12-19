"use client";

import { Pencil } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Feedback";
import { UnderlineTabs } from "@/components/ui/Kit";
import { currentSemester } from "@/lib/library";
import type { Profile } from "@/lib/types";
import { mediaUrl } from "@/lib/media";

export interface ProfileTab {
  value: string;
  label: string;
}

/**
 * Whose profile this is: the banner (or a soft band), the avatar overlapping it, the name as
 * the page's one h1 with roll number, programme, batch and the current semester under it,
 * the bio, and, on your own profile or for admins, the section tabs routed by ?tab=.
 */
export function ProfileHeader({ profile, isOwner, tabs, tab }: { profile: Profile; isOwner: boolean; tabs: ProfileTab[]; tab: string }) {
  const base = `/profile/${encodeURIComponent(profile.id)}`;
  const semester = profile.programme === "BS" ? currentSemester(profile.batch_year) : null;

  return (
    <header>
      <Banner src={profile.banner_url} />
      <div className="flex flex-col gap-3 px-1 sm:flex-row sm:items-end sm:gap-5 sm:px-5">
        {/* The brand gradient as a ring around the photo, with a gap of the sheet's colour inside it */}
        <span className="-mt-12 shrink-0 self-start rounded-full bg-[image:var(--brand-gradient)] p-[3px] ring-4 ring-[var(--ground)] max-sm:-mt-10 sm:self-end">
          <span className="block rounded-full bg-[var(--ground)] p-[3px]">
            <Avatar name={profile.name} src={profile.avatar_url} size={104} className="rounded-full max-sm:h-20! max-sm:w-20!" />
          </span>
        </span>
        <div className="min-w-0 flex-1 sm:pb-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 data-plain className="text-h1 break-words">{profile.name}</h1>
            {isOwner ? <span className="pill accent">You</span> : null}
            {profile.role === "admin" ? <span className="pill">Admin</span> : null}
            {profile.status === "pending" ? <Badge variant="warning">Waiting for approval</Badge> : null}
            {profile.status === "banned" ? <Badge variant="error">Banned</Badge> : null}
          </div>
          <p className="mt-1 text-[15px] text-[var(--muted)]">
            <span className="tabular font-medium text-[var(--text)]">{profile.roll_no}</span>
            {profile.programme ? ` · ${profile.programme}` : ""}
            {profile.batch_year ? ` ${profile.batch_year}` : ""}
            {semester ? ` · Semester ${semester}` : ""}
          </p>
        </div>
        {isOwner && tab !== "details" ? (
          <ButtonLink href={`${base}?tab=details`} variant="secondary" className="self-start sm:self-end">
            <Pencil size={15} strokeWidth={1.8} aria-hidden="true" />
            Edit profile
          </ButtonLink>
        ) : null}
      </div>

      {profile.bio?.trim() ? <p className="mt-4 max-w-[60ch] whitespace-pre-line px-1 text-[15px] leading-relaxed text-[var(--text)] sm:px-5">{profile.bio.trim()}</p> : null}

      {tabs.length > 1 ? (
        <UnderlineTabs className="mt-6" label="Profile sections" value={tab} tabs={tabs.map((item) => ({ ...item, href: `${base}?tab=${item.value}` }))} />
      ) : null}
    </header>
  );
}

/** The soft band, or the uploaded image cropped to it. */
export function Banner({ src, className }: { src?: string | null; className?: string }) {
  return (
    <div
      className={
        className ??
        "h-32 overflow-hidden rounded-[var(--radius-card)] bg-[linear-gradient(135deg,var(--pill-accent-bg),var(--surface)_70%)] sm:h-40"
      }
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaUrl(src) ?? undefined} alt="" className="h-full w-full object-cover" />
      ) : null}
    </div>
  );
}

/** The header's loading layout at its real size. */
export function ProfileHeaderSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="h-32 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] sm:h-40" />
      <div className="flex flex-col gap-3 px-1 sm:flex-row sm:items-end sm:gap-5 sm:px-5">
        <span className="-mt-10 block h-[92px] w-[92px] shrink-0 rounded-full bg-[var(--rule)] ring-4 ring-[var(--ground)] sm:-mt-12 sm:h-[116px] sm:w-[116px]" />
        <div className="min-w-0 flex-1 sm:pb-1">
          <Skeleton className="h-8 w-56 max-w-full" />
          <Skeleton className="mt-2 h-4 w-64 max-w-full" />
        </div>
      </div>
    </div>
  );
}
