"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import type { LibraryActivity } from "@/lib/types";
import { timeAgo } from "@/lib/utils";

type Place = { course?: string | null; folder?: string | null; semester?: number | null };

const placeLabel = (place?: Place) => {
  if (!place?.course) return "Unfiled";
  return place.folder ? `${place.course} › ${place.folder}` : place.course;
};

function describe(entry: LibraryActivity) {
  switch (entry.action) {
    case "uploaded":
      return `uploaded it${entry.details.course ? ` to ${placeLabel(entry.details)}` : ""}`;
    case "moved":
      return `moved it from ${placeLabel(entry.details.from)} to ${placeLabel(entry.details.to)}`;
    case "replaced_file":
      return "replaced the file";
    default:
      return "edited the details";
  }
}

/** A file's history, newest first: who uploaded, moved and edited it. */
export function ActivityList({ itemId, version }: { itemId: string; version?: string | null }) {
  const [state, setState] = useState<{ id: string; rows: LibraryActivity[] } | null>(null);
  const rows = state?.id === itemId ? state.rows : null;

  useEffect(() => {
    let alive = true;
    void supabase
      .from("library_activity")
      .select("id, kind, item_id, actor_id, action, details, at, actor:profiles!actor_id(id, name)")
      .eq("item_id", itemId)
      .order("at", { ascending: false })
      .limit(8)
      .then(({ data, error }) => {
        if (alive) setState({ id: itemId, rows: error ? [] : ((data ?? []) as unknown as LibraryActivity[]) });
      });
    return () => {
      alive = false;
    };
  }, [itemId, version]);

  if (!rows?.length) return null;
  return (
    <section className="mt-6">
      <h3 className="mb-2 text-sm font-semibold text-[var(--text)]">Activity</h3>
      <ol className="space-y-2.5 border-l border-[var(--rule)] pl-4">
        {rows.map((entry) => (
          <li key={entry.id} className="relative text-sm">
            <span className="absolute -left-[1.3rem] top-1.5 h-2 w-2 rounded-full bg-[var(--control-strong)]" aria-hidden="true" />
            <span className="text-[var(--text)]">
              {entry.actor ? (
                <Link href={`/profile/${entry.actor.id}`} className="font-medium hover:underline">
                  {entry.actor.name}
                </Link>
              ) : (
                <span className="font-medium">A former member</span>
              )}{" "}
              {describe(entry)}
            </span>
            <span className="block text-xs text-[var(--muted)]">{timeAgo(entry.at)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
