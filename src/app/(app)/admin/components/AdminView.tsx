"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ButtonLink } from "@/components/ui/Button";
import { LockedScreen, Skeleton } from "@/components/ui/Feedback";
import { PageHeader, UnderlineTabs } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { isDemoMode, supabase } from "@/lib/supabase";
import type { AdminAuditLog, AdminStats, Profile, RegisteredRollNo } from "@/lib/types";
import { useAuth } from "@/providers/AuthProvider";
import {
  ADMIN_TABS,
  loadAudit,
  loadCourses,
  loadProfiles,
  loadRegistry,
  loadStats,
  parseTab,
  sinceWhen,
  tabHref,
  useSource,
  waitingOf,
  type AdminTab,
  type CourseRow,
  type LogAction,
  type Source,
} from "./adminData";
import AuditSection from "./AuditSection";
import ContentSection from "./ContentSection";
import CoursesSection from "./CoursesSection";
import OverviewSection, { OverviewSkeleton } from "./OverviewSection";
import PendingSection from "./PendingSection";
import SystemSection from "./SystemSection";
import UsersSection from "./UsersSection";

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const settle = () => new Promise((resolve) => window.setTimeout(resolve, reducedMotion() ? 0 : 220));

/** On a phone the one primary goes full width; the header keeps it on the right above that. */
const HEADER_CLASS = "max-sm:[&>div:first-child>div:last-child]:w-full";

/**
 * Admin: who is waiting, what was shared, and is the project inside its plan? The finding
 * names the queue, the underline tabs route each area through ?tab=, and every block loads,
 * fails and retries on its own.
 */
export function AdminView() {
  const { profile } = useAuth();
  const params = useSearchParams();
  const tab = parseTab(params.get("tab"));
  const isAdmin = profile?.role === "admin";

  const stats = useSource(isAdmin, loadStats);
  const profiles = useSource(isAdmin, loadProfiles);
  const registry = useSource(isAdmin, loadRegistry);
  const audit = useSource(isAdmin, loadAudit);
  const courses = useSource(isAdmin, loadCourses);

  const people = useMemo(() => new Map((profiles.data ?? []).map((person) => [person.id, person])), [profiles.data]);
  const waiting = useMemo(() => (profiles.data ? waitingOf(profiles.data) : null), [profiles.data]);

  /* ─── Audit writes (actions the database does not already log itself) ─── */

  const setAudit = audit.set;
  const logAdminAction = useCallback<LogAction>(
    async (actionType, targetType, targetId, details) => {
      if (!profile) return;
      const { data, error } = await supabase
        .from("admin_audit_logs")
        .insert({ admin_id: profile.id, action_type: actionType, target_type: targetType, target_id: targetId, details })
        .select("*, admin:admin_id(id, name, roll_no)")
        .single();
      if (error) {
        toast.error("Couldn't write the audit entry.", { description: error.message });
        return;
      }
      if (data) setAudit((list) => [data as AdminAuditLog, ...list]);
    },
    [profile, setAudit],
  );

  /** Changes made by triggers (bans, role changes, removed uploads) appear after a short reload. */
  const retryAudit = audit.retry;
  const refreshAudit = useCallback(() => window.setTimeout(retryAudit, 400), [retryAudit]);

  /* ─── Approve and reject: one flow for the overview, the approvals table and the users menu ─── */

  const [leaving, setLeaving] = useState<ReadonlySet<string>>(() => new Set());
  const [rejecting, setRejecting] = useState<Profile | null>(null);
  const [rejectBusy, setRejectBusy] = useState(false);
  const setProfiles = profiles.set;
  const setStats = stats.set;

  const markLeaving = useCallback((ids: string[], on: boolean) => {
    setLeaving((current) => {
      const next = new Set(current);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });
  }, []);

  const approve = useCallback(
    async (list: Profile[]) => {
      if (!list.length) return;
      const ids = list.map((person) => person.id);
      markLeaving(ids, true);
      const [{ error }] = await Promise.all([supabase.from("profiles").update({ status: "active" }).in("id", ids), settle()]);
      markLeaving(ids, false);
      const names = list.length === 1 ? list[0].name : list.length === 2 ? `${list[0].name} and ${list[1].name}` : `${list.length} students`;
      if (error) {
        toast.error(`Couldn't approve ${names}.`, { description: error.message });
        return;
      }
      setProfiles((current) => current.map((person) => (ids.includes(person.id) ? { ...person, status: "active" } : person)));
      setStats((current) =>
        current ? { ...current, users_active: current.users_active + ids.length, users_pending: Math.max(0, current.users_pending - ids.length) } : current,
      );
      toast.success(`Approved ${names}.`);
      for (const person of list) {
        await logAdminAction("approve_user", "user", person.id, { name: person.name, roll_no: person.roll_no });
      }
    },
    [logAdminAction, markLeaving, setProfiles, setStats],
  );

  const reject = useCallback(async () => {
    const person = rejecting;
    if (!person) return;
    setRejectBusy(true);
    // The server route checks that the caller is an admin, then removes the person's files and account
    let error: string | null = null;
    if (isDemoMode) {
      const result = await supabase.from("profiles").delete().eq("id", person.id);
      error = result.error?.message ?? null;
    } else {
      try {
        const { data } = await supabase.auth.getSession();
        const response = await fetch("/api/admin/delete-user", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
          body: JSON.stringify({ user_id: person.id }),
        });
        if (!response.ok) error = ((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? `The server answered ${response.status}.`;
      } catch {
        error = "The connection dropped. Try again.";
      }
    }
    if (error) {
      setRejectBusy(false);
      toast.error(`Couldn't reject ${person.name}.`, { description: error });
      return;
    }
    setRejectBusy(false);
    setRejecting(null);
    markLeaving([person.id], true);
    await settle();
    markLeaving([person.id], false);
    setProfiles((current) => current.filter((candidate) => candidate.id !== person.id));
    setStats((current) => (current ? { ...current, users_pending: Math.max(0, current.users_pending - 1) } : current));
    toast(`Rejected ${person.name}.`);
    await logAdminAction("reject_user", "user", person.id, { name: person.name, roll_no: person.roll_no });
  }, [logAdminAction, markLeaving, rejecting, setProfiles, setStats]);

  /* ─── Keep the selected tab in view when the row scrolls on a phone ─── */

  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabsRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab]);

  if (!profile) return <AdminSkeleton />;
  if (!isAdmin) return <LockedScreen title="Admin only" description="Only administrators can open Admin." />;

  const tabs = ADMIN_TABS.map((item) => ({
    ...item,
    href: tabHref(item.value),
    count: item.value === "approvals" && waiting?.length ? waiting.length : undefined,
  }));

  return (
    <div className="@container">
      <PageHeader
        title="Admin"
        finding={<Finding waiting={waiting} failed={profiles.error && !profiles.data} />}
        actions={
          tab !== "approvals" && waiting?.length ? (
            <ButtonLink href={tabHref("approvals")} scroll={false} variant="primary" className="max-sm:w-full">
              Review approvals
            </ButtonLink>
          ) : null
        }
        className={HEADER_CLASS}
      >
        <div ref={tabsRef} className="mt-5">
          <UnderlineTabs tabs={tabs} value={tab} label="Admin areas" className="[&_[role=tab]]:min-w-11 [&_[role=tab]]:justify-center" />
        </div>
      </PageHeader>

      <div key={tab} role="tabpanel" aria-label={ADMIN_TABS.find((item) => item.value === tab)?.label} className="animate-fade-in">
        <TabBody
          tab={tab}
          me={profile}
          sources={{ stats, profiles, registry, audit, courses }}
          people={people}
          leaving={leaving}
          onApprove={approve}
          onReject={setRejecting}
          logAdminAction={logAdminAction}
          refreshAudit={refreshAudit}
        />
      </div>

      <ConfirmDialog
        open={rejecting !== null}
        onClose={() => (rejectBusy ? undefined : setRejecting(null))}
        onConfirm={() => void reject()}
        loading={rejectBusy}
        title={rejecting ? `Reject ${rejecting.name}?` : "Reject"}
        description={
          rejecting
            ? `${rejecting.name} (${rejecting.roll_no}) loses the sign-up request and the account is removed. They can sign up again later.`
            : ""
        }
        confirmLabel="Reject"
      />
    </div>
  );
}

type Sources = {
  stats: Source<AdminStats | null>;
  profiles: Source<Profile[]>;
  registry: Source<RegisteredRollNo[]>;
  audit: Source<AdminAuditLog[]>;
  courses: Source<CourseRow[]>;
};

function TabBody({
  tab,
  me,
  sources,
  people,
  leaving,
  onApprove,
  onReject,
  logAdminAction,
  refreshAudit,
}: {
  tab: AdminTab;
  me: Profile;
  sources: Sources;
  people: Map<string, Profile>;
  leaving: ReadonlySet<string>;
  onApprove: (list: Profile[]) => Promise<void>;
  onReject: (person: Profile) => void;
  logAdminAction: LogAction;
  refreshAudit: () => void;
}) {
  const { stats, profiles, registry, audit, courses } = sources;
  switch (tab) {
    case "users":
      return <UsersSection profiles={profiles} me={me} leaving={leaving} onApprove={onApprove} onReject={onReject} onChanged={refreshAudit} />;
    case "approvals":
      return <PendingSection profiles={profiles} registry={registry} leaving={leaving} onApprove={onApprove} onReject={onReject} logAdminAction={logAdminAction} />;
    case "content":
      return <ContentSection me={me} courses={courses} logAdminAction={logAdminAction} onRemoved={refreshAudit} />;
    case "courses":
      return <CoursesSection courses={courses} logAdminAction={logAdminAction} />;
    case "system":
      return <SystemSection stats={stats} onRepaired={refreshAudit} />;
    case "audit":
      return <AuditSection audit={audit} people={people} />;
    default:
      return <OverviewSection stats={stats} profiles={profiles} audit={audit} people={people} leaving={leaving} onApprove={onApprove} />;
  }
}

/** The one finding under the h1, computed from the waiting rows. */
function Finding({ waiting, failed }: { waiting: Profile[] | null; failed: boolean }) {
  if (failed) return <>Couldn&apos;t count who is waiting for approval.</>;
  if (!waiting) return <Skeleton className="inline-block h-4 w-72 max-w-full align-middle" />;
  if (!waiting.length) return <>No one is waiting for approval.</>;
  const newest = waiting[0];
  const since = sinceWhen(newest.created_at);
  if (waiting.length === 1) return <>{`${newest.name} is waiting for approval${since ? ` since ${since}` : ""}.`}</>;
  return <>{`${waiting.length} students are waiting for approval; the newest is ${newest.name}${since ? `, since ${since}` : ""}.`}</>;
}

/** The final layout in grey while the session and the first rows arrive. */
export function AdminSkeleton() {
  return (
    <div className="@container">
      <PageHeader title="Admin" finding={<Skeleton className="inline-block h-4 w-72 max-w-full align-middle" />} className={HEADER_CLASS}>
        <div aria-hidden="true" className="mt-5 flex h-11 items-center gap-6 overflow-hidden border-b border-[var(--border)]">
          {ADMIN_TABS.map((item) => (
            <Skeleton key={item.value} className="h-3.5 w-16 shrink-0" />
          ))}
        </div>
      </PageHeader>
      <OverviewSkeleton />
    </div>
  );
}
