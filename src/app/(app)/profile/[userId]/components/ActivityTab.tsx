"use client";

import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorBlock } from "@/components/ui/Feedback";
import { RowCard } from "@/components/ui/Kit";
import type { Profile } from "@/lib/types";
import { clockTime, shortDate, timeAgo } from "@/lib/utils";
import { firstNameOf, plural, type ActivityItem, type Source } from "./data";
import { RowIcon, RowSkeletons, SettingsSection, SettingsStack } from "./parts";

/** Activity: the latest 20 events as row cards, newest first, each opening what it names. */
export default function ActivityTab({
  profile,
  isOwner,
  activity,
}: {
  profile: Profile;
  isOwner: boolean;
  activity: Source<ActivityItem[]>;
}) {
  const items = activity.data;
  const oldest = items?.length ? items[items.length - 1].at : null;
  const summary = items
    ? items.length
      ? `${plural(items.length, "event")} since ${shortDate(oldest)}, the latest ${timeAgo(items[0].at).replace(/^(Yesterday|Just now)$/, (word) => word.toLowerCase())}.`
      : isOwner
        ? "Uploads, stars and circles you join show here."
        : `${firstNameOf(profile.name)}'s uploads and circles show here.`
    : undefined;

  return (
    <SettingsStack>
      <SettingsSection title="Activity" summary={summary}>
        {activity.error && !items ? (
          <ErrorBlock what="activity" lastUpdated={activity.updatedAt ? clockTime(activity.updatedAt) : undefined} onRetry={activity.retry} />
        ) : !items ? (
          <RowSkeletons count={4} />
        ) : !items.length ? (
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
        ) : (
          <div className="space-y-2">
            {items.map((item) => (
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
        )}
      </SettingsSection>
    </SettingsStack>
  );
}
