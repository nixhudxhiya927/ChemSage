"use client";

import { Suspense } from "react";
import { LibraryView } from "@/components/library/LibraryView";
import { LoadingCard, LockedScreen } from "@/components/ui/Feedback";
import { useAuth } from "@/providers/AuthProvider";

/**
 * Past Papers. Deep links: ?open=<id> shows a paper, ?sem=, ?course=, ?year=, ?type=, ?q=,
 * ?mine=1 and ?sort= set the filters, and ?new=1 (the New menu) opens Contribute.
 */
export default function PastPapersPage() {
  const { profile } = useAuth();
  if (!profile) return <LoadingCard title="Loading past papers" />;
  if (profile.status !== "active") {
    return <LockedScreen title="Past Papers" description="Past papers open once an admin approves your account." />;
  }
  return (
    <Suspense fallback={<LoadingCard title="Loading past papers" />}>
      <LibraryView kind="paper" profile={profile} />
    </Suspense>
  );
}
