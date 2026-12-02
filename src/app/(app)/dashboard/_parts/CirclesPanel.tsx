"use client";

import { Avatar } from "@/components/ui/Avatar";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorBlock } from "@/components/ui/Feedback";
import { Panel, RowCard, ViewAll } from "@/components/ui/Kit";
import { clockTime, cn, timeAgo } from "@/lib/utils";
import { firstNameOf, plainPreview, type ChatsData, type CircleRow } from "./data";
import type { Source } from "./hooks";
import { RowsSkeleton } from "./pieces";

const ROWS = 3;

function preview(circle: CircleRow, userId: string) {
  const last = circle.last;
  if (!last) return "No posts yet";
  const who = last.senderId === userId ? "You" : last.isAnon ? "Anonymous" : firstNameOf(last.senderName) || "A classmate";
  return `${who}: ${plainPreview(last.content)}`;
}

function CircleCard({ circle, userId }: { circle: CircleRow; userId: string }) {
  return (
    <RowCard
      href={circle.href}
      leading={<Avatar name={circle.name} size={32} />}
      title={
        <span className="flex items-baseline gap-2">
          <span className={cn("min-w-0 flex-1 truncate", circle.unread && "font-semibold")}>{circle.name}</span>
          {circle.unread ? (
            <span className="size-1.5 shrink-0 self-center rounded-full bg-[var(--text)]">
              <span className="sr-only">Unread</span>
            </span>
          ) : null}
          {circle.last ? <span className="shrink-0 text-xs font-normal text-[var(--muted)]">{timeAgo(circle.last.createdAt)}</span> : null}
        </span>
      }
      meta={preview(circle, userId)}
    />
  );
}

/** Row 3, right: the latest post in each circle the student belongs to, plus the Global Hub, newest first. */
export function CirclesPanel({ userId, chats }: { userId: string; chats: Source<ChatsData> }) {
  let body: React.ReactNode;
  if (chats.error) {
    body = <ErrorBlock what="circles" lastUpdated={chats.updatedAt ? clockTime(chats.updatedAt) : undefined} onRetry={chats.retry} />;
  } else if (!chats.data) {
    body = <RowsSkeleton count={ROWS} leading="disc" label="Loading circles" />;
  } else {
    const { circles, joined } = chats.data;
    // With no circle joined, the Global Hub still shows; the empty line points to Discover
    const rows = joined ? circles.slice(0, ROWS) : circles.filter((c) => c.isHub).slice(0, 1);
    body = (
      <div className="flex flex-col gap-2">
        {rows.length ? (
          <ul className="flex flex-col gap-2">
            {rows.map((circle) => (
              <li key={circle.id}>
                <CircleCard circle={circle} userId={userId} />
              </li>
            ))}
          </ul>
        ) : null}
        {!joined ? (
          <EmptyState
            title="You are not in a circle yet."
            action={
              <ButtonLink href="/groups" variant="secondary" size="sm">
                Discover circles
              </ButtonLink>
            }
          />
        ) : null}
      </div>
    );
  }

  return (
    <Panel
      title="Circles"
      titleId="home-circles"
      count={chats.data && !chats.error ? `${chats.data.joined} joined` : undefined}
      action={<ViewAll href="/groups" label="View all circles" />}
      className="col-span-12 @min-[700px]:col-span-6"
    >
      {body}
    </Panel>
  );
}
