"use client";

import { useCallback, useEffect, useState } from "react";
import { FileText, ScrollText, StarOff, Users, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { ButtonLink, IconButton } from "@/components/ui/Button";
import { EmptyState, ErrorBlock } from "@/components/ui/Feedback";
import { categoryLabel, courseShort } from "@/lib/labels";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { clockTime, timeAgo } from "@/lib/utils";
import { plural } from "./data";
import { ActionRow, RowIcon, RowSkeletons, SettingsSection, SettingsStack } from "./parts";

interface StarRow {
  id: string;
  created_at: string;
  resource_id: string | null;
  paper_id: string | null;
  room_id: string | null;
  resource: { id: string; title: string; category: string } | null;
  paper: { id: string; subject: string; course_code?: string | null; exam_type: string; year?: number | null } | null;
  room: { id: string; name: string } | null;
}

interface Starred {
  row: StarRow;
  icon: LucideIcon;
  title: string;
  where: string;
  href?: string;
}

function describe(row: StarRow): Starred {
  if (row.resource) {
    return {
      row,
      icon: FileText,
      title: row.resource.title,
      where: `Vault, ${categoryLabel(row.resource.category)}`,
      href: `/vault?file=${encodeURIComponent(row.resource.id)}`,
    };
  }
  if (row.paper) {
    const code = courseShort(row.paper.course_code ?? "");
    return {
      row,
      icon: ScrollText,
      title: [code || row.paper.subject, row.paper.exam_type, row.paper.year].filter(Boolean).join(" "),
      where: code ? `Past papers, ${row.paper.subject}` : "Past papers",
      href: `/archive?q=${encodeURIComponent(row.paper.course_code || row.paper.subject)}`,
    };
  }
  if (row.room) {
    return { row, icon: Users, title: row.room.name, where: "Circles", href: `/groups/${encodeURIComponent(row.room.id)}` };
  }
  // The starred item was removed or is hidden from this account
  return { row, icon: FileText, title: "An item that's no longer available", where: "Removed" };
}

/**
 * Starred: what the person keeps, newest first, each row opening the item where it lives.
 * Unstar removes it at once, with Undo in the toast.
 */
export default function BookmarksTab({ profile, onChange }: { profile: Profile; onChange?: () => void }) {
  const [items, setItems] = useState<Starred[] | null>(null);
  const [error, setError] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    supabase
      .from("stars")
      .select(
        "id, created_at, resource_id, paper_id, room_id, resource:resources!resource_id(id, title, category), paper:exam_papers!paper_id(id, subject, course_code, exam_type, year), room:rooms!room_id(id, name)",
      )
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .then(
        ({ data, error: loadError }) => {
          if (!alive) return;
          if (loadError) {
            setError(true);
            return;
          }
          setItems(((data ?? []) as unknown as StarRow[]).map(describe));
          setUpdatedAt(new Date());
          setError(false);
        },
        () => {
          if (alive) setError(true);
        },
      );
    return () => {
      alive = false;
    };
  }, [profile.id, attempt]);

  const retry = useCallback(() => {
    setError(false);
    setAttempt((n) => n + 1);
  }, []);

  const unstar = async (item: Starred) => {
    const index = items?.indexOf(item) ?? 0;
    setItems((prev) => prev?.filter((other) => other !== item) ?? prev);
    const { error: deleteError } = await supabase.from("stars").delete().eq("id", item.row.id);
    if (deleteError) {
      setItems((prev) => (prev ? [...prev.slice(0, index), item, ...prev.slice(index)] : prev));
      toast.error(`Couldn't unstar ${item.title}.`);
      return;
    }
    onChange?.();
    toast(`Unstarred ${item.title}.`, {
      duration: 5000,
      action: {
        label: "Undo",
        onClick: async () => {
          const { row } = item;
          const { error: insertError } = await supabase.from("stars").insert({
            id: row.id,
            user_id: profile.id,
            resource_id: row.resource_id,
            paper_id: row.paper_id,
            room_id: row.room_id,
            created_at: row.created_at,
          });
          if (insertError) {
            toast.error(`Couldn't star ${item.title} again.`);
            return;
          }
          setItems((prev) => (prev ? [...prev.slice(0, index), item, ...prev.slice(index)] : prev));
          onChange?.();
        },
      },
    });
  };

  const files = items?.filter((item) => item.row.resource).length ?? 0;
  const papers = items?.filter((item) => item.row.paper).length ?? 0;
  const circles = items?.filter((item) => item.row.room).length ?? 0;
  const summary = items
    ? items.length
      ? `${[files ? plural(files, "file") : "", papers ? plural(papers, "paper") : "", circles ? plural(circles, "circle") : ""].filter(Boolean).join(", ") || plural(items.length, "item")}.`
      : "Star files and papers to keep them here."
    : undefined;

  return (
    <SettingsStack>
      <SettingsSection title="Starred" summary={summary}>
        {error && !items ? (
          <ErrorBlock what="starred files" lastUpdated={updatedAt ? clockTime(updatedAt) : undefined} onRetry={retry} />
        ) : !items ? (
          <RowSkeletons count={3} />
        ) : !items.length ? (
          <EmptyState
            title="Nothing starred yet."
            action={
              <ButtonLink href="/vault" variant="secondary" size="sm">
                Open the Vault
              </ButtonLink>
            }
          />
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.row.id}>
                <ActionRow
                  href={item.href}
                  leading={<RowIcon icon={item.icon} />}
                  title={item.title}
                  meta={item.where}
                  muted={!item.href}
                  trailing={<span className="tabular shrink-0 text-xs text-[var(--muted)]">{timeAgo(item.row.created_at)}</span>}
                  action={
                    <IconButton aria-label={`Unstar ${item.title}`} title="Unstar" onClick={() => void unstar(item)}>
                      <StarOff size={16} strokeWidth={1.5} aria-hidden="true" />
                    </IconButton>
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
    </SettingsStack>
  );
}
