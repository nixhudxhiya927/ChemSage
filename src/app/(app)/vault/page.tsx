"use client";

import { LoadingCard, LockedScreen } from "@/components/ui/Feedback";
import { useAuth } from "@/providers/AuthProvider";
import { VaultView } from "./VaultView";

/**
 * Resource Vault: the department's shared files, by semester and folder.
 * Deep links: ?file=<id> opens a file's details, ?view=starred lists starred files,
 * ?sort=newest|name|downloads|size|oldest|updated sets the order, ?folder=<id> and
 * ?semester=<n> open a place, and ?new=1 (the New menu) opens Upload notes.
 */
export default function ResourceVaultPage() {
  const { profile } = useAuth();
  if (!profile) return <LoadingCard title="Loading the Vault" />;
  if (profile.status !== "active") {
    return <LockedScreen title="Resource Vault" description="The Vault opens once an admin approves your account." />;
  }
  return <VaultView profile={profile} />;
}
