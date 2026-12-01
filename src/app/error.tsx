"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCcw } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/Button";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("React Error Boundary caught an error:", error);
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-base)] p-6">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--error-border)] bg-[var(--error-muted)] text-[var(--error)]">
          <AlertTriangle size={22} />
        </div>
        <p className="text-overline mb-2 text-[var(--error)]">Something went wrong</p>
        <h1 className="text-h1">This page didn&apos;t load</h1>
        <p className="text-body mx-auto mt-3 max-w-sm">
          {error.message || "An unexpected error occurred while loading this page."}
        </p>
        {error.digest ? <p className="text-mono mt-2 text-[0.6875rem] text-[var(--fg-faint)]">Reference: {error.digest}</p> : null}
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <Button size="lg" onClick={() => reset()}>
            <RefreshCcw size={16} /> Try again
          </Button>
          <ButtonLink href="/dashboard" variant="secondary" size="lg">
            Go to dashboard
          </ButtonLink>
        </div>
        <p className="mt-6 text-xs text-[var(--fg-faint)]">
          Still stuck? <Link href="/" className="font-semibold text-[var(--accent)] hover:underline">Return to the home page</Link>.
        </p>
      </div>
    </div>
  );
}
