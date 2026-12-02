"use client";

import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorBlock } from "@/components/ui/Feedback";
import { FigureTile, Missing, Panel, ProgressBar, RowCard, ViewAll } from "@/components/ui/Kit";
import type { Profile } from "@/lib/types";
import { clockTime, timeAgo } from "@/lib/utils";
import { listOf, plural, type ActivityItem, type CompletenessField, type ProfileStats, type Source } from "./data";
import { RowIcon, RowSkeletons } from "./parts";

const loadingFigure = <span aria-hidden="true" className="skeleton inline-block h-8 w-14 align-middle" />;
const loadingCaption = <span aria-hidden="true" className="skeleton inline-block h-3 w-24 align-middle" />;

/**
 * Overview: four figure tiles at 3/3/3/3 (2 x 2 under 900px of column), then Activity and
 * Completeness at 6 + 6, ending level. Another student's profile shows About in place of
 * Completeness, which only the owner can act on.
 */
export default function OverviewTab({
  profile,
  isOwner,
  stats,
  activity,
  completeness,
  tabHref,
}: {
  profile: Profile;
  isOwner: boolean;
  stats: Source<ProfileStats>;
  activity: Source<ActivityItem[]>;
  completeness: { percent: number; missing: CompletenessField[] };
  tabHref: (tab: string) => string;
}) {
  const s = stats.data;
  const waiting = !s && stats.loading;

  return (
    <div className="space-y-4">
      {stats.error && !s ? (
        <ErrorBlock what="contribution figures" onRetry={stats.retry} className="rounded-[var(--radius-card)] bg-[var(--surface)] p-5" />
      ) : null}

      <div className="grid grid-cols-2 gap-4 @min-[900px]:grid-cols-4">
        <FigureTile label="Reputation" value={profile.reputation_score ?? 0} caption="5 per upload, 2 per star" />
        <FigureTile
          label="Uploads"
          value={s ? s.uploads : waiting ? loadingFigure : <Missing />}
          caption={s ? plural(s.downloads, "download") : waiting ? loadingCaption : undefined}
          href={isOwner ? tabHref("uploads") : undefined}
        />
        <FigureTile
          label="Starred"
          value={s ? s.starred : waiting ? loadingFigure : <Missing />}
          caption={s ? s.starredCaption || undefined : waiting ? loadingCaption : undefined}
          href={isOwner ? tabHref("starred") : undefined}
        />
        <FigureTile
          label="Circles"
          value={s ? s.circles : waiting ? loadingFigure : <Missing />}
          caption={s ? (s.circleNames.length ? s.circleNames.join(", ") : undefined) : waiting ? loadingCaption : undefined}
          href={isOwner ? "/groups" : undefined}
        />
      </div>

      <div className="grid gap-4 @min-[680px]:grid-cols-2">
        <Panel title="Activity" action={<ViewAll href={tabHref("activity")} label="View all activity" />}>
          <ActivityRows activity={activity} isOwner={isOwner} />
        </Panel>
        {isOwner ? <CompletenessPanel completeness={completeness} tabHref={tabHref} /> : <AboutPanel profile={profile} />}
      </div>
    </div>
  );
}

function ActivityRows({ activity, isOwner }: { activity: Source<ActivityItem[]>; isOwner: boolean }) {
  if (activity.error && !activity.data) {
    return <ErrorBlock what="activity" lastUpdated={activity.updatedAt ? clockTime(activity.updatedAt) : undefined} onRetry={activity.retry} />;
  }
  if (!activity.data) return <RowSkeletons count={3} />;
  if (!activity.data.length) {
    return (
      <EmptyState
        title="No activity yet."
        action={
          isOwner ? (
            <ButtonLink href="/vault?new=1" variant="secondary" size="sm">
              Upload notes
            </ButtonLink>
          ) : undefined
        }
      />
    );
  }
  return (
    <div className="space-y-2">
      {activity.data.slice(0, 3).map((item) => (
        <RowCard
          key={item.id}
          href={item.href}
          leading={<RowIcon icon={item.icon} />}
          title={item.title}
          meta={item.where}
          trailing={<span className="tabular shrink-0 text-xs text-[var(--muted)]">{timeAgo(item.at)}</span>}
        />
      ))}
    </div>
  );
}

function CompletenessPanel({
  completeness,
  tabHref,
}: {
  completeness: { percent: number; missing: CompletenessField[] };
  tabHref: (tab: string) => string;
}) {
  const { percent, missing } = completeness;
  return (
    <Panel title="Completeness" meta={percent === 100 ? "Complete" : undefined}>
      <p className="text-kpi">
        {percent}
        <span className="ml-1 text-sm text-[var(--muted)]">%</span>
      </p>
      <ProgressBar className="mt-3" value={percent} max={100} startLabel="0%" endLabel="100%" label="Profile completeness" />
      {missing.length ? (
        <div className="mt-4 space-y-2">
          {missing.map((field) =>
            field.locked ? (
              <RowCard key={field.key} title={field.label} meta="Ask an admin to add it." />
            ) : (
              <RowCard
                key={field.key}
                href={field.tab ? tabHref(field.tab) : field.href}
                ariaLabel={`Add ${field.label.toLowerCase()}, adds ${field.weight}%`}
                title={field.label}
                meta={`Adds ${field.weight}%`}
                trailing={<span className="shrink-0 text-sm font-medium text-[var(--text)]">Add</span>}
              />
            ),
          )}
        </div>
      ) : (
        <p className="mt-4 text-sm text-[var(--muted)]">Every field is filled in.</p>
      )}
    </Panel>
  );
}

function AboutPanel({ profile }: { profile: Profile }) {
  const interests = profile.academic_interests ?? [];
  const subjects = profile.preferred_subjects ?? [];
  return (
    <Panel title="About">
      <dl className="space-y-4">
        <div>
          <dt className="text-xs text-[var(--muted)]">Bio</dt>
          <dd className="mt-1 text-sm text-[var(--text)]">{profile.bio?.trim() ? profile.bio : <Missing label="No bio" />}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--muted)]">Research interests</dt>
          <dd className="mt-1 text-sm text-[var(--text)]">{interests.length ? listOf(interests) : <Missing label="None listed" />}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--muted)]">Preferred subjects</dt>
          <dd className="mt-1 text-sm text-[var(--text)]">{subjects.length ? listOf(subjects) : <Missing label="None listed" />}</dd>
        </div>
      </dl>
    </Panel>
  );
}
