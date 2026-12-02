"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorBlock } from "@/components/ui/Feedback";
import { Missing, RowCard } from "@/components/ui/Kit";
import { supabase } from "@/lib/supabase";
import type { AdminAuditLog, Profile } from "@/lib/types";
import { clockTime, formatDateTime, timeAgo } from "@/lib/utils";
import { firstNameOf, plural } from "./data";
import { ReadOnlyField, RowIcon, RowSkeletons, SettingsSection, SettingsStack } from "./parts";

/** What an admin did to this account, in words. */
const ACTION_LABEL: Record<string, string> = {
  approve_user: "Approved",
  reject_user: "Rejected",
  ban_user: "Banned",
  unban_user: "Unbanned",
  make_admin: "Made admin",
  grant_admin: "Made admin",
  revoke_admin: "Removed as admin",
  repair_user: "Repaired the profile",
};

function actionLabel(type?: string | null) {
  const key = (type ?? "").trim().toLowerCase().replace(/\s+/g, "_");
  if (ACTION_LABEL[key]) return ACTION_LABEL[key];
  const words = key.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Changed";
}

const STATUS: Record<string, { label: string; variant: "neutral" | "warning" | "error" }> = {
  active: { label: "Active", variant: "neutral" },
  pending: { label: "Waiting for approval", variant: "warning" },
  banned: { label: "Banned", variant: "error" },
};

/**
 * Admin, on another student's profile and only for admins: the account's record and its
 * moderation history. Approving, banning and roles stay in the Admin view.
 */
export default function AdminTab({ profile }: { profile: Profile }) {
  const [logs, setLogs] = useState<AdminAuditLog[] | null>(null);
  const [error, setError] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    supabase
      .from("admin_audit_logs")
      .select("*, admin:admin_id(name)")
      .eq("target_type", "user")
      .eq("target_id", profile.id)
      .order("created_at", { ascending: false })
      .then(
        ({ data, error: loadError }) => {
          if (!alive) return;
          if (loadError) {
            setError(true);
            return;
          }
          setLogs((data ?? []) as AdminAuditLog[]);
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

  const status = STATUS[profile.status] ?? { label: profile.status, variant: "neutral" as const };
  const first = firstNameOf(profile.name);

  return (
    <SettingsStack>
      <SettingsSection title="Account record" summary={`${status.label}, ${profile.role === "admin" ? "admin" : "student"}. Only admins see this tab.`}>
        <dl className="grid gap-4 sm:grid-cols-2">
          <ReadOnlyField label="Status">
            <Badge variant={status.variant}>{status.label}</Badge>
          </ReadOnlyField>
          <ReadOnlyField label="Role">
            <span className="text-[var(--text)]">{profile.role === "admin" ? "Admin" : "Student"}</span>
          </ReadOnlyField>
          <ReadOnlyField label="Registered">
            {profile.created_at ? <span className="tabular text-[var(--text)]">{formatDateTime(profile.created_at)}</span> : <Missing label="Not recorded" />}
          </ReadOnlyField>
          <ReadOnlyField label="Last active">
            {profile.last_active ? <span className="tabular text-[var(--text)]">{timeAgo(profile.last_active)}</span> : <Missing label="Not recorded" />}
          </ReadOnlyField>
          <ReadOnlyField label="Account ID" className="sm:col-span-2">
            <span className="tabular break-all text-[var(--text)]">{profile.id}</span>
          </ReadOnlyField>
        </dl>
        <div className="mt-4 flex justify-end">
          <ButtonLink href="/admin?tab=users" variant="secondary">
            Manage in Admin
          </ButtonLink>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Moderation history"
        summary={logs ? (logs.length ? `${plural(logs.length, "action")}, the latest ${timeAgo(logs[0].created_at).replace(/^(Yesterday|Just now)$/, (word) => word.toLowerCase())}.` : `No actions on ${first}'s account.`) : undefined}
      >
        {error && !logs ? (
          <ErrorBlock what="moderation history" lastUpdated={updatedAt ? clockTime(updatedAt) : undefined} onRetry={retry} />
        ) : !logs ? (
          <RowSkeletons count={2} />
        ) : !logs.length ? (
          <EmptyState title={`No moderation actions on ${first}'s account.`} />
        ) : (
          <ul className="space-y-2">
            {logs.map((log) => (
              <li key={log.id}>
                <RowCard
                  leading={<RowIcon icon={ShieldCheck} />}
                  title={actionLabel(log.action_type)}
                  meta={log.admin?.name ? `By ${log.admin.name}` : "By an admin"}
                  trailing={
                    <time dateTime={log.created_at} title={formatDateTime(log.created_at)} className="tabular shrink-0 text-xs text-[var(--muted)]">
                      {timeAgo(log.created_at)}
                    </time>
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
