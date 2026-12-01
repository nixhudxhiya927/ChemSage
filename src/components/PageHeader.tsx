"use client";

import { usePathname } from "next/navigation";
import { moduleForPath } from "@/components/navItems";
import { formatBadge } from "@/lib/utils";
import type { Profile } from "@/lib/types";

/**
 * Page title block. The eyebrow carries the module's colour chip and its
 * section name, so the header reads like the top band of a label.
 */
export function PageHeader({
  title,
  description,
  profile,
  action,
  eyebrow,
}: {
  title: string;
  description?: string;
  profile?: Profile | null;
  action?: React.ReactNode;
  /** Overrides the section name derived from the current route */
  eyebrow?: string;
}) {
  const pathname = usePathname();
  const navModule = moduleForPath(pathname);
  const color = navModule?.color ?? "var(--accent)";
  const label = eyebrow ?? navModule?.group ?? "Workspace";

  return (
    <header className="mb-6 flex animate-slide-up flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <p className="text-overline mb-2 flex items-center gap-2 text-[var(--fg-faint)]">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px]" style={{ background: color }} />
          {label}
          {profile ? (
            <>
              <span aria-hidden="true">/</span>
              <span>{formatBadge(profile.programme, profile.batch_year)}</span>
            </>
          ) : null}
        </p>
        <h1 className="text-h1">{title}</h1>
        {description ? <p className="text-body mt-1.5 max-w-2xl">{description}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
    </header>
  );
}
