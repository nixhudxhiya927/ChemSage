"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronRight, Download, Hash } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorBlock, Skeleton } from "@/components/ui/Feedback";
import { Segmented } from "@/components/ui/Kit";
import { FAMILY_LABEL, FAMILY_TINT, categoryLabel, fileFamily, semesterLabel } from "@/lib/library";
import type { Profile, ProfileContact } from "@/lib/types";
import { shortDate } from "@/lib/utils";
import {
  ContactAction,
  CopyButton,
  MailIcon,
  PhoneIcon,
  WhatsAppIcon,
  formatPhone,
  mailHref,
  telHref,
  whatsappHref,
} from "@/app/(app)/people/_parts/contact";
import { firstNameOf, plural, type Contributions, type Source } from "./data";

type Filter = "all" | "papers" | "notes";

interface Row {
  id: string;
  href: string;
  title: string;
  meta: string;
  family: ReturnType<typeof fileFamily>;
  downloads: number;
  at: string;
}

/**
 * The profile's first view: how to reach the person (email, phone when shared, roll number)
 * beside everything they have contributed, newest first.
 */
export default function OverviewTab({
  profile,
  isOwner,
  contact,
  contributions,
}: {
  profile: Profile;
  isOwner: boolean;
  contact: Source<ProfileContact | null>;
  contributions: Source<Contributions>;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-6 lg:col-start-2 lg:row-start-1">
        <ContactCard profile={profile} isOwner={isOwner} contact={contact} />
        {profile.academic_interests?.length ? (
          <section aria-labelledby="interests-title" className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-5">
            <h2 id="interests-title" className="text-h2">
              Interests
            </h2>
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {profile.academic_interests.map((item) => (
                <li key={item} className="rounded-[var(--radius-control)] bg-[var(--raised)] px-3 py-1 text-sm text-[var(--text)] shadow-[inset_0_0_0_1px_var(--border)]">
                  {item}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">
        <ContributionsPanel profile={profile} isOwner={isOwner} source={contributions} />
      </div>
    </div>
  );
}

function ContactCard({ profile, isOwner, contact }: { profile: Profile; isOwner: boolean; contact: Source<ProfileContact | null> }) {
  const phone = contact.data?.phone ?? null;
  const hidden = isOwner && contact.data && !contact.data.phone_visible;

  return (
    <section aria-labelledby="contact-title" className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-5">
      <h2 id="contact-title" className="text-h2">
        Contact
      </h2>
      <dl className="mt-2 divide-y divide-[var(--rule)] text-sm">
        <Line icon={<Hash size={15} strokeWidth={1.7} />} label="Roll number">
          <span className="tabular font-medium text-[var(--text)]">{profile.roll_no}</span>
          <CopyButton value={profile.roll_no} what="roll number" className="-my-1.5 -mr-2 ml-auto" />
        </Line>
        {profile.email ? (
          <Line icon={<MailIcon size={15} strokeWidth={1.7} />} label="Email">
            <a href={mailHref(profile.email)} className="min-w-0 truncate text-[var(--accent-ink)] hover:underline">
              {profile.email}
            </a>
            <CopyButton value={profile.email} what="email" className="-my-1.5 -mr-2 ml-auto" />
          </Line>
        ) : null}
        {contact.loading && !contact.data ? (
          <div className="py-3">
            <Skeleton className="h-4 w-40" />
          </div>
        ) : phone ? (
          <Line icon={<PhoneIcon size={15} strokeWidth={1.7} />} label="Phone">
            <span className="min-w-0">
              <span className="tabular block text-[var(--text)]">{formatPhone(phone)}</span>
              {hidden ? <span className="block text-xs text-[var(--muted)]">Hidden from others</span> : null}
            </span>
            <CopyButton value={formatPhone(phone)} what="phone number" className="-my-1.5 -mr-2 ml-auto" />
          </Line>
        ) : (
          <div className="py-3 text-[var(--muted)]">
            {isOwner ? (
              <Link href={`/profile/${profile.id}?tab=details`} className="text-link -my-3 text-sm">
                Add your phone number
              </Link>
            ) : (
              `${firstNameOf(profile.name)} hasn't shared a phone number.`
            )}
          </div>
        )}
      </dl>
      {!isOwner && (profile.email || phone) ? (
        <div className="-mx-1 mt-3 flex flex-wrap">
          {profile.email ? <ContactAction href={mailHref(profile.email)} icon={MailIcon} label="Email" /> : null}
          {phone ? <ContactAction href={telHref(phone)} icon={PhoneIcon} label="Call" /> : null}
          {phone ? <ContactAction href={whatsappHref(phone)} icon={WhatsAppIcon} label="WhatsApp" external /> : null}
        </div>
      ) : null}
    </section>
  );
}

function Line({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-3 py-1">
      <dt className="flex shrink-0 items-center text-[var(--muted)]">
        <span aria-hidden="true">{icon}</span>
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="flex min-w-0 flex-1 items-center gap-2">{children}</dd>
    </div>
  );
}

function ContributionsPanel({ profile, isOwner, source }: { profile: Profile; isOwner: boolean; source: Source<Contributions> }) {
  const [filter, setFilter] = useState<Filter>("all");
  const data = source.data;

  const rows = useMemo<Row[]>(() => {
    if (!data) return [];
    const papers: Row[] = data.papers.map((paper) => ({
      id: `p-${paper.id}`,
      href: `/papers?open=${paper.id}`,
      title: `${paper.course_code || paper.title} ${paper.exam_type} ${paper.year}`,
      meta: ["Past paper", paper.course_code ? paper.title : "", semesterLabel(paper.semester)].filter(Boolean).join(" · "),
      family: fileFamily(paper.file_type, paper.file_url),
      downloads: paper.download_count ?? 0,
      at: paper.created_at,
    }));
    const notes: Row[] = data.notes.map((note) => ({
      id: `n-${note.id}`,
      href: `/vault?open=${note.id}`,
      title: note.title,
      meta: [categoryLabel(note.category), note.course_code ?? "", semesterLabel(note.semester)].filter(Boolean).join(" · "),
      family: fileFamily(note.file_type, note.file_url),
      downloads: note.download_count ?? 0,
      at: note.created_at,
    }));
    const list = filter === "papers" ? papers : filter === "notes" ? notes : [...papers, ...notes];
    return list.sort((a, b) => b.at.localeCompare(a.at));
  }, [data, filter]);

  const first = firstNameOf(profile.name);
  const total = data ? data.papers.length + data.notes.length : 0;

  return (
    <section aria-labelledby="contributions-title" className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="contributions-title" className="text-h2">
            Contributions
          </h2>
          {data ? (
            <p className="mt-0.5 text-sm text-[var(--muted)]">
              {total
                ? `${plural(data.papers.length, "paper")} and ${plural(data.notes.length, "file")}, downloaded by ${plural(data.downloads, "person", "people")} in all.`
                : isOwner
                  ? "You haven't shared anything yet."
                  : `${first} hasn't shared anything yet.`}
            </p>
          ) : (
            <Skeleton className="mt-1.5 h-4 w-64 max-w-full" />
          )}
        </div>
        {total ? (
          <Segmented
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All" },
              { value: "papers", label: "Papers" },
              { value: "notes", label: "Vault" },
            ]}
          />
        ) : null}
      </div>

      <div className="mt-4">
        {source.error && !data ? (
          <ErrorBlock what="contributions" onRetry={source.retry} />
        ) : !data ? (
          <ul aria-hidden="true" className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)]">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-3 border-b border-[var(--rule)] px-4 py-3 last:border-b-0">
                <span className="h-10 w-10 shrink-0 rounded-[var(--radius-md)] bg-[var(--rule)]" />
                <span className="min-w-0 flex-1">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="mt-2 h-3 w-1/3" />
                </span>
              </li>
            ))}
          </ul>
        ) : !total ? (
          isOwner ? (
            <div className="flex flex-col items-start gap-3 rounded-[var(--radius-card)] border border-dashed border-[var(--control)] p-6">
              <p className="text-sm text-[var(--muted)]">Share a past paper or your notes and they show up here, with how many people downloaded them.</p>
              <div className="flex flex-wrap gap-2">
                <ButtonLink href="/papers?new=1" size="sm">
                  Contribute a paper
                </ButtonLink>
                <ButtonLink href="/vault?new=1" variant="secondary" size="sm">
                  Upload notes
                </ButtonLink>
              </div>
            </div>
          ) : (
            <EmptyState title={`Nothing from ${first} yet.`} />
          )
        ) : !rows.length ? (
          <EmptyState title={filter === "papers" ? "No past papers." : "No Vault files."} />
        ) : (
          <ul className="stagger overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--raised)]">
            {rows.map((row) => (
              <li key={row.id} className="border-b border-[var(--rule)] last:border-b-0">
                <Link href={row.href} className="group flex min-h-16 items-center gap-3 px-4 py-2.5 transition-colors duration-[var(--t-hover)] hover:bg-[var(--surface)]">
                  <FileBadge family={row.family} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-[var(--text)]">{row.title}</span>
                    <span className="block truncate text-xs text-[var(--muted)]">
                      {row.meta}
                      {row.meta ? " · " : ""}
                      {shortDate(row.at)}
                    </span>
                  </span>
                  <span className="hidden shrink-0 items-center gap-1 text-xs text-[var(--muted)] tabular sm:flex" title="People who downloaded it">
                    <Download size={13} strokeWidth={1.8} aria-hidden="true" />
                    {row.downloads}
                    <span className="sr-only"> downloads</span>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-[var(--faint)] transition-transform duration-[var(--t-hover)] group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function FileBadge({ family }: { family: ReturnType<typeof fileFamily> }) {
  const tint = FAMILY_TINT[family];
  return (
    <span
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[10px] font-bold tracking-wide"
      style={{ background: tint.bg, color: tint.ink }}
    >
      {FAMILY_LABEL[family].toUpperCase().slice(0, 4)}
    </span>
  );
}
