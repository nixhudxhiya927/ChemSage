"use client";

import { Suspense } from "react";
import { LibraryView } from "@/components/library/LibraryView";
import { LoadingCard, LockedScreen } from "@/components/ui/Feedback";
import { useAuth } from "@/providers/AuthProvider";

/**
 * Resource Vault: notes, lab manuals and references, filed by semester and course.
 * Deep links: ?open=<id>, ?sem=, ?course=, ?type=, ?q=, ?mine=1, ?sort= and ?new=1.
 */
export default function ResourceVaultPage() {
  const { profile } = useAuth();
  if (!profile) return <LoadingCard title="Loading the Vault" />;
  if (profile.status !== "active") {
    return <LockedScreen title="Resource Vault" description="The Vault opens once an admin approves your account." />;
  }
  return (
    <Suspense fallback={<LoadingCard title="Loading the Vault" />}>
      <LibraryView kind="note" profile={profile} />
    </Suspense>
  );
}
