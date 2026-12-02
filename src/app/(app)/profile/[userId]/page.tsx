"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { ErrorBlock, LockedScreen } from "@/components/ui/Feedback";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { shortDate } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import AcademicTab from "./components/AcademicTab";
import ActivityTab from "./components/ActivityTab";
import AdminTab from "./components/AdminTab";
import BookmarksTab from "./components/BookmarksTab";
import ContentTab from "./components/ContentTab";
import { completenessOf, firstNameOf, loadActivity, loadProfileStats, profileFinding, useSource } from "./components/data";
import MediaTab from "./components/MediaTab";
import OverviewTab from "./components/OverviewTab";
import PersonalTab from "./components/PersonalTab";
import { ProfileHeader, ProfileHeaderSkeleton, type ProfileTab } from "./components/ProfileHeader";
import SecurityTab from "./components/SecurityTab";
import SettingsTab from "./components/SettingsTab";

/** Your own profile: every area. Admin appears only to admins, on someone else's profile. */
const OWNER_TABS: ProfileTab[] = [
  { value: "overview", label: "Overview" },
  { value: "personal", label: "Personal" },
  { value: "academic", label: "Academic" },
  { value: "media", label: "Media" },
  { value: "activity", label: "Activity" },
  { value: "uploads", label: "Uploads" },
  { value: "starred", label: "Starred" },
  { value: "security", label: "Security" },
  { value: "settings", label: "Settings" },
];
const OTHER_TABS: ProfileTab[] = [
  { value: "overview", label: "Overview" },
  { value: "activity", label: "Activity" },
];
const ADMIN_TAB: ProfileTab = { value: "admin", label: "Admin" };

/**
 * A student's profile: whose it is and what their uploads have done, then one area at a
 * time through ?tab=. Another student's profile shows Overview and Activity and a Message
 * button. The view is keyed by the person, so moving between profiles starts clean.
 */
export default function ProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  return (
    <Suspense fallback={<ProfileLoading />}>
      <ProfileView key={userId} userId={userId} />
    </Suspense>
  );
}

function ProfileLoading() {
  return (
    <div role="status" aria-label="Loading profile">
      <ProfileHeaderSkeleton />
    </div>
  );
}

function ProfileView({ userId }: { userId: string }) {
  const params = useSearchParams();
  const { profile: me, refreshProfile } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle()
      .then(
        ({ data, error }) => {
          if (!alive) return;
          if (error) {
            setStatus("error");
            return;
          }
          if (!data) {
            setStatus("missing");
            return;
          }
          setProfile(data as Profile);
          setStatus("ready");
        },
        () => {
          if (alive) setStatus("error");
        },
      );
    return () => {
      alive = false;
    };
  }, [userId, attempt]);

  const isOwner = me?.id === userId;
  const isAdmin = me?.role === "admin";
  const sourceKey = status === "ready" ? userId : null;
  const stats = useSource(sourceKey, loadProfileStats);
  const activity = useSource(sourceKey, loadActivity);

  const tabs = useMemo(() => (isOwner ? OWNER_TABS : isAdmin ? [...OTHER_TABS, ADMIN_TAB] : OTHER_TABS), [isOwner, isAdmin]);
  const requested = (params.get("tab") ?? "overview").toLowerCase();
  const tab = tabs.some((item) => item.value === requested) ? requested : "overview";

  const activityCount = activity.data ? activity.data.length : (stats.data?.activityCount ?? null);
  const completeness = useMemo(() => (profile ? completenessOf(profile, activityCount) : null), [profile, activityCount]);

  const onProfileChange = useCallback(
    (next: Profile) => {
      setProfile(next);
      // The top bar and menus read the signed-in profile; keep them in step
      if (isOwner) void refreshProfile();
    },
    [isOwner, refreshProfile],
  );

  const retryProfile = useCallback(() => {
    setStatus("loading");
    setAttempt((n) => n + 1);
  }, []);

  if (status === "loading") return <ProfileLoading />;
  if (status === "missing") {
    return (
      <LockedScreen
        title="Profile not found"
        description="This person isn't on ChemSAGE, or their profile is hidden from you."
        action={
          <ButtonLink href="/dashboard" variant="secondary">
            Open Home
          </ButtonLink>
        }
      />
    );
  }
  if (status === "error" || !profile || !completeness) {
    return (
      <div>
        <h1 className="text-h1">Profile</h1>
        <ErrorBlock className="mt-4" what="this profile" onRetry={retryProfile} />
      </div>
    );
  }

  const finding = stats.data
    ? profileFinding(profile, isOwner, stats.data, completeness.percent)
    : stats.error
      ? isOwner
        ? `Your profile is ${completeness.percent}% complete.`
        : `${firstNameOf(profile.name)} joined ${shortDate(profile.created_at) || "ChemSAGE"}.`
      : null;
  const tabLabel = tabs.find((item) => item.value === tab)?.label ?? "Overview";
  const tabHref = (value: string) => `/profile/${encodeURIComponent(profile.id)}?tab=${value}`;

  return (
    <div className="@container">
      <ProfileHeader profile={profile} finding={finding} isOwner={isOwner} tabs={tabs} tab={tab} />

      <div role="tabpanel" aria-label={tabLabel} className="mt-8">
        {tab === "overview" ? (
          <OverviewTab profile={profile} isOwner={isOwner} stats={stats} activity={activity} completeness={completeness} tabHref={tabHref} />
        ) : null}
        {tab === "personal" && isOwner ? <PersonalTab profile={profile} onSaved={onProfileChange} /> : null}
        {tab === "academic" && isOwner ? <AcademicTab profile={profile} onSaved={onProfileChange} /> : null}
        {tab === "media" && isOwner ? <MediaTab profile={profile} onSaved={onProfileChange} /> : null}
        {tab === "activity" ? <ActivityTab profile={profile} isOwner={isOwner} activity={activity} /> : null}
        {tab === "uploads" && isOwner ? <ContentTab profile={profile} isOwner={isOwner} isAdmin={isAdmin} onChange={stats.retry} /> : null}
        {tab === "starred" && isOwner ? <BookmarksTab profile={profile} onChange={stats.retry} /> : null}
        {tab === "security" && isOwner ? <SecurityTab profile={profile} /> : null}
        {tab === "settings" && isOwner ? <SettingsTab /> : null}
        {tab === "admin" && isAdmin && !isOwner ? <AdminTab profile={profile} /> : null}
      </div>
    </div>
  );
}
