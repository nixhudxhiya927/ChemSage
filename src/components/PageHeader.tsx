"use client";

import type { Profile } from "@/lib/types";

/** Page title, one line of explanation, and the page's main actions. */
export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  /** Kept for older call sites; the header no longer shows the programme badge */
  profile?: Profile | null;
  action?: React.ReactNode;
  /** Kept for older call sites; headers no longer carry an eyebrow label */
  eyebrow?: string;
}) {
  return (
    <header className="mb-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-[clamp(1.875rem,3.6vw,2.5rem)] font-bold leading-[1.05]">{title}</h1>
        {description ? <p className="mt-3 max-w-[60ch] text-[0.9375rem] leading-relaxed text-[var(--fg-muted)]">{description}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-3">{action}</div> : null}
    </header>
  );
}
