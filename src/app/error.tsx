"use client";

import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";

/** A view that threw: one h1, one plain sentence, the way back and a retry. */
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
    <main className="mx-auto flex min-h-dvh w-full max-w-[calc(400px+var(--page-pad)*2)] flex-col justify-center bg-[var(--ground)] px-[var(--page-pad)] py-12">
      <h1 className="text-h1">This page didn&apos;t load</h1>
      <p className="text-body mt-2">Something went wrong while opening it. Try again, or go back to the dashboard.</p>
      {error.digest ? <p className="text-caption mt-2 break-all tabular">Reference {error.digest}</p> : null}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
        <ButtonLink href="/dashboard" variant="secondary">
          Back to dashboard
        </ButtonLink>
        <Button variant="text" onClick={() => reset()}>
          Try again
        </Button>
      </div>
    </main>
  );
}
