"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/providers/AuthProvider";
import { LoadingCard, LockedScreen } from "@/components/ui/Feedback";
import { Button } from "@/components/ui/Button";

function FullScreen({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh w-full items-center justify-center bg-[var(--bg-base)]">{children}</div>;
}

export function AppRouteGate({ children }: { children: React.ReactNode }) {
  const { loading, session, profile, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  // The proxy already redirects signed-out requests. This covers the cases it
  // can't see: signing out in another tab, and demo mode (no server session).
  useEffect(() => {
    if (!loading && !session) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [loading, session, router, pathname]);

  if (loading || !session) {
    return (
      <FullScreen>
        <LoadingCard />
      </FullScreen>
    );
  }

  const leave = (
    <Button
      variant="secondary"
      onClick={async () => {
        await signOut();
        router.replace("/login");
      }}
    >
      Sign out
    </Button>
  );

  if (profile && profile.status === "pending") {
    return (
      <FullScreen>
        <LockedScreen
          title="Account pending approval"
          description="Your account has been created, but an administrator still needs to approve it. You'll be able to sign in as soon as that's done."
          action={leave}
        />
      </FullScreen>
    );
  }

  if (profile && profile.status === "banned") {
    return (
      <FullScreen>
        <LockedScreen
          title="Account disabled"
          description="This account is currently banned. Contact the Chemistry department admin if you think this is a mistake."
          action={leave}
        />
      </FullScreen>
    );
  }

  return <>{children}</>;
}

export function AuthRouteGate({ children }: { children: React.ReactNode }) {
  const { loading, session, profile } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    // Only redirect to app if user is logged in AND approved (active)
    if (session && profile?.status === "active") {
      router.replace("/dashboard");
    }
    // If session exists but profile is pending/banned, stay on auth pages
    // This happens when they sign in and get redirected back from login page
  }, [loading, profile?.status, router, session]);

  if (loading) {
    return (
      <FullScreen>
        <LoadingCard />
      </FullScreen>
    );
  }

  return <>{children}</>;
}
