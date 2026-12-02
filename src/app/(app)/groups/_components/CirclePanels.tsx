"use client";

import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Missing } from "@/components/ui/Kit";
import { cn } from "@/lib/utils";
import { circleBlurb, membersLabel, postTime, transitionName, type Circle, type CirclePerson } from "./circles";

/*
 * A circle as a tonal panel: the name at 14/600, the subject in 12px muted, two lines of
 * description, then a foot with up to four 24px discs, the member count and either the
 * last post time (Your circles, the whole panel is a link) or Join (Discover).
 */

const panelMotion = "transition-[background-color,transform] duration-[var(--t-ui)] ease-[var(--ease-out)]";

/** Up to four 24px discs, overlapped, each cut out of the panel behind it. */
export function AvatarStack({ people, max = 4 }: { people: CirclePerson[]; max?: number }) {
  const shown = people.slice(0, max);
  if (!shown.length) return null;
  return (
    <span aria-hidden="true" className="flex shrink-0 -space-x-1.5">
      {shown.map((person) => (
        <Avatar
          key={person.id}
          name={person.name}
          src={person.avatar_url}
          size={24}
          className={cn(
            "rounded-full ring-2 ring-[var(--surface)]",
            panelMotion,
            "group-hover:ring-[var(--panel-hover)]",
          )}
        />
      ))}
    </span>
  );
}

function PanelBody({ circle }: { circle: Circle }) {
  const blurb = circleBlurb(circle);
  return (
    <>
      <h3 className="truncate text-h2">{circle.name}</h3>
      <p className="mt-0.5 truncate text-xs text-[var(--muted)]">{circle.location || <Missing label="No subject" />}</p>
      <p className="mt-3 line-clamp-2 min-h-10 text-sm text-[var(--muted)]">{blurb || <Missing label="No description" />}</p>
    </>
  );
}

/** Your circles: the whole panel opens the circle; the fill steps on hover. */
export function JoinedCirclePanel({ circle }: { circle: Circle }) {
  return (
    <Link
      href={`/groups/${circle.id}`}
      style={{ viewTransitionName: transitionName(circle.id) }}
      className={cn("panel group flex flex-col hover:bg-[var(--panel-hover)] active:scale-[0.985]", panelMotion)}
    >
      <PanelBody circle={circle} />
      <div className="mt-4 flex min-w-0 items-center gap-3">
        <AvatarStack people={circle.members} />
        <span className="truncate text-xs text-[var(--muted)] tabular">{membersLabel(circle.members.length)}</span>
        <span className="ml-auto shrink-0 text-xs text-[var(--muted)] tabular">
          {circle.lastPostAt ? `Last post ${postTime(circle.lastPostAt).replace(/^Yesterday$/, "yesterday")}` : "No posts yet"}
        </span>
      </div>
    </Link>
  );
}

/** Discover: the same anatomy with a 32px secondary Join pill (a 44px box). */
export function DiscoverCirclePanel({ circle, onJoin, joining }: { circle: Circle; onJoin: () => void; joining?: boolean }) {
  return (
    <article style={{ viewTransitionName: transitionName(circle.id) }} className="panel flex flex-col">
      <PanelBody circle={circle} />
      <div className="mt-4 flex min-w-0 items-center gap-3">
        <AvatarStack people={circle.members} />
        <span className="truncate text-xs text-[var(--muted)] tabular">{membersLabel(circle.members.length)}</span>
        <Button
          variant="secondary"
          size="sm"
          onClick={onJoin}
          disabled={joining}
          aria-label={`Join ${circle.name}`}
          className="-my-1.5 ml-auto"
        >
          Join
        </Button>
      </div>
    </article>
  );
}

/** A panel while loading: the final anatomy as flat grey bars at their real sizes. */
export function CirclePanelSkeleton({ withAction }: { withAction?: boolean }) {
  const bar = "block animate-skeleton rounded-[var(--radius-bar)] bg-[var(--rule)] motion-reduce:animate-none";
  return (
    <div aria-hidden="true" className="panel flex flex-col">
      <span className={cn(bar, "my-0.5 h-4 w-40")} />
      <span className={cn(bar, "mt-1.5 h-3 w-28")} />
      <span className="mt-3 flex min-h-10 flex-col justify-center gap-2">
        <span className={cn(bar, "h-3.5 w-full")} />
        <span className={cn(bar, "h-3.5 w-3/4")} />
      </span>
      <span className="mt-4 flex items-center gap-3">
        <span className="flex -space-x-1.5">
          {[0, 1, 2].map((index) => (
            <span key={index} className="size-6 rounded-full bg-[var(--rule)] ring-2 ring-[var(--surface)]" />
          ))}
        </span>
        <span className={cn(bar, "h-3 w-16")} />
        {withAction ? (
          <span className="ml-auto h-8 w-14 animate-skeleton rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
        ) : (
          <span className={cn(bar, "ml-auto h-3 w-20")} />
        )}
      </span>
    </div>
  );
}
