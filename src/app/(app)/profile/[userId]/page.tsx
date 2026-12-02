"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { ErrorBlock, LockedScreen } from "@/components/ui/Feedback";
import { supabase } from "@/lib/supabase";
import type { Profile, ProfileContact } from "@/lib/types";
import { useAuth } from "@/providers/AuthProvider";
import AcademicTab from "./components/AcademicTab";
import AdminTab from "./components/AdminTab";
import ContactSection from "./components/ContactSection";
import { loadContact, loadContributions, useSource } from "./components/data";
import MediaTab from "./components/MediaTab";
import OverviewTab from "./components/OverviewTab";
import { RowSkeletons, SettingsStack } from "./components/parts";
import PersonalTab from "./components/PersonalTab";
import { ProfileHeader, ProfileHeaderSkeleton, type ProfileTab } from "./components/ProfileHeader";
import SecurityTab from "./components/SecurityTab";
import SettingsTab from "./components/SettingsTab";

/** Your own profile: the overview and the settings behind Edit profile. */
const OWNER_TABS: ProfileTab[] = [
  { value: "overview", label: "Overview" },
  { value: "details", label: "Details" },
  { value: "photos", label: "Photo and banner" },
  { value: "security", label: "Password and sign-in" },
  { value: "appearance", label: "Appearance" },
];
const ADMIN_TABS: ProfileTab[] = [
  { value: "overview", label: "Overview" },
  { value: "admin", label: "Admin" },
];

/**
 * A member's profile: who they are, how to reach them and what they have contributed.
 * Your own profile adds the settings tabs (?tab=); admins see an Admin tab on others.
 * The view is keyed by the person, so moving between profiles starts clean.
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
          if (error) return setStatus("error");
          if (!data) return setStatus("missing");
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
  const contributions = useSource(sourceKey, loadContributions);
  const contact = useSource(sourceKey, loadContact);

  const tabs = useMemo(() => (isOwner ? OWNER_TABS : isAdmin ? ADMIN_TABS : []), [isOwner, isAdmin]);
  const requested = (params.get("tab") ?? "overview").toLowerCase();
  const tab = tabs.some((item) => item.value === requested) ? requested : "overview";

  const onProfileChange = useCallback(
    (next: Profile) => {
      setProfile(next);
      // The top bar and menus read the signed-in profile; keep them in step
      if (isOwner) void refreshProfile();
    },
    [isOwner, refreshProfile],
  );

  const onContactChange = useCallback((next: ProfileContact | null) => contact.set(() => next), [contact]);

  if (status === "loading") return <ProfileLoading />;
  if (status === "missing") {
    return (
      <LockedScreen
        title="Profile not found"
        description="This person isn't on ChemSAGE, or their profile is hidden from you."
        action={
          <ButtonLink href="/people" variant="secondary">
            Open People
          </ButtonLink>
        }
      />
    );
  }
  if (status === "error" || !profile) {
    return (
      <div>
        <h1 className="text-h1">Profile</h1>
        <ErrorBlock
          className="mt-4"
          what="this profile"
          onRetry={() => {
            setStatus("loading");
            setAttempt((n) => n + 1);
          }}
        />
      </div>
    );
  }

  const tabLabel = tabs.find((item) => item.value === tab)?.label ?? "Overview";

  return (
    <div className="@container">
      <ProfileHeader profile={profile} isOwner={isOwner} tabs={tabs} tab={tab} />

      <div role={tabs.length ? "tabpanel" : undefined} aria-label={tabs.length ? tabLabel : undefined} className="mt-8">
        {tab === "overview" ? <OverviewTab profile={profile} isOwner={isOwner} contact={contact} contributions={contributions} /> : null}
        {tab === "details" && isOwner ? (
          <SettingsStack>
            <PersonalTab profile={profile} onSaved={onProfileChange} />
            {contact.loading && !contact.data && !contact.error ? (
              <RowSkeletons count={1} />
            ) : (
              <ContactSection key={contact.data?.updated_at ?? "none"} profile={profile} contact={contact.data} onSaved={onContactChange} />
            )}
            <AcademicTab profile={profile} onSaved={onProfileChange} />
          </SettingsStack>
        ) : null}
        {tab === "photos" && isOwner ? <MediaTab profile={profile} onSaved={onProfileChange} /> : null}
        {tab === "security" && isOwner ? <SecurityTab profile={profile} /> : null}
        {tab === "appearance" && isOwner ? <SettingsTab /> : null}
        {tab === "admin" && isAdmin && !isOwner ? <AdminTab profile={profile} /> : null}
      </div>
    </div>
  );
}
