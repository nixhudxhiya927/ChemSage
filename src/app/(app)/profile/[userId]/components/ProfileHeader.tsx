"use client";

import { MessageSquare } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Feedback";
import { UnderlineTabs } from "@/components/ui/Kit";
import type { Profile } from "@/lib/types";
import { identityLine } from "./data";

export interface ProfileTab {
  value: string;
  label: string;
  count?: number;
}

/**
 * Whose profile this is: a 120px plain band (or the uploaded banner) at radius 22, the 96px
 * avatar overlapping it by 32px, the name as the view's one h1 with the computed finding and
 * the identity line beside it, then the underline tabs routed by ?tab=.
 */
export function ProfileHeader({
  profile,
  finding,
  isOwner,
  tabs,
  tab,
}: {
  profile: Profile;
  finding: React.ReactNode;
  isOwner: boolean;
  tabs: ProfileTab[];
  tab: string;
}) {
  const identity = identityLine(profile);
  const base = `/profile/${encodeURIComponent(profile.id)}`;

  return (
    <header>
      <Banner src={profile.banner_url} />
      <div className="flex flex-col gap-3 px-4 sm:flex-row sm:items-start sm:gap-5 sm:px-5">
        <Avatar
          name={profile.name}
          src={profile.avatar_url}
          size={96}
          className="-mt-8 rounded-full ring-4 ring-[var(--ground)] max-sm:h-18! max-sm:w-18!"
        />
        <div className="min-w-0 flex-1 sm:pt-3">
          <h1 className="text-h1 break-words">{profile.name}</h1>
          {finding ? <p className="mt-1 text-sm text-[var(--muted)]">{finding}</p> : <Skeleton className="mt-2 h-4 w-72 max-w-full" />}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--muted)]">
            <span className="tabular">{identity}</span>
            {profile.status === "pending" ? <Badge variant="warning">Waiting for approval</Badge> : null}
            {profile.status === "banned" ? <Badge variant="error">Banned</Badge> : null}
          </p>
        </div>
        {!isOwner && profile.status === "active" ? (
          <ButtonLink href={`/hub/${encodeURIComponent(profile.id)}`} variant="secondary" className="self-start sm:mt-3">
            <MessageSquare size={16} strokeWidth={1.5} aria-hidden="true" />
            Message
          </ButtonLink>
        ) : null}
      </div>

      <UnderlineTabs
        className="mt-6"
        label="Profile sections"
        value={tab}
        tabs={tabs.map((item) => ({ ...item, href: `${base}?tab=${item.value}` }))}
      />
    </header>
  );
}

/** The plain band, or the uploaded image cropped to it. */
export function Banner({ src, className }: { src?: string | null; className?: string }) {
  return (
    <div className={className ?? "h-30 overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface)]"}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : null}
    </div>
  );
}

/** The header's loading layout: band, disc, title and finding bars, and the tab rule. */
export function ProfileHeaderSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="h-30 rounded-[var(--radius-card)] bg-[var(--surface)]" />
      <div className="flex flex-col gap-3 px-4 sm:flex-row sm:items-start sm:gap-5 sm:px-5">
        <span className="-mt-8 block h-18 w-18 shrink-0 rounded-full bg-[var(--rule)] ring-4 ring-[var(--ground)] sm:h-24 sm:w-24" />
        <div className="min-w-0 flex-1 sm:pt-3">
          <Skeleton className="h-8 w-56 max-w-full" />
          <Skeleton className="mt-2 h-4 w-80 max-w-full" />
          <Skeleton className="mt-2 h-4 w-40" />
        </div>
      </div>
      <div className="mt-6 flex h-11 items-center gap-6 border-b border-[var(--border)]">
        {[64, 56, 72, 48, 60].map((width) => (
          <span key={width} className="block" style={{ width }}>
            <Skeleton className="h-4 w-full" />
          </span>
        ))}
      </div>
    </div>
  );
}
