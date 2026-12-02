"use client";

import "./globals.css";
import { useEffect } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { THEME_STORAGE_KEY } from "@/lib/theme";

/**
 * Last-resort error screen. It replaces the root layout, so it brings its own html and
 * body, the stylesheet and the theme: one h1, one plain sentence, the way back and a retry.
 * The way back is a plain anchor so it reloads the app from scratch.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // The root layout's theme script is gone with it, so read the stored choice (or the system's) here
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
      const dark = stored ? stored === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    } catch {
      document.documentElement.dataset.theme = "light";
    }
  }, []);

  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh bg-[var(--ground)] text-[var(--text)] antialiased">
        <main className="mx-auto flex min-h-dvh w-full max-w-[calc(400px+var(--page-pad)*2)] flex-col justify-center px-[var(--page-pad)] py-12">
          <h1 className="text-h1">ChemSAGE couldn&apos;t start</h1>
          <p className="text-body mt-2">Something stopped the app from loading. Try again, or reload the dashboard.</p>
          {error.digest ? <p className="text-caption mt-2 break-all tabular">Reference {error.digest}</p> : null}
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full reload is the point after a root crash */}
            <a href="/dashboard" className={buttonClasses({ variant: "secondary" })}>
              Back to dashboard
            </a>
            <button type="button" onClick={() => reset()} className={buttonClasses({ variant: "text" })}>
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
