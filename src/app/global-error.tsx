"use client";

/**
 * Last-resort error screen. It replaces the root layout, so the stylesheet and
 * fonts may not be loaded: everything here is styled inline.
 */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#f5f4f0", color: "#0d1b2e", fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif" }}>
        <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <div style={{ maxWidth: 420, textAlign: "center" }}>
            <p style={{ margin: "0 0 8px", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#c4321f" }}>
              Something went wrong
            </p>
            <h1 style={{ margin: 0, fontSize: 28, lineHeight: 1.15 }}>ChemSAGE couldn&apos;t start</h1>
            <p style={{ margin: "12px 0 28px", fontSize: 14, lineHeight: 1.6, color: "#46546a" }}>
              A critical error stopped the page from loading. Try again, or refresh in a moment.
            </p>
            <button
              type="button"
              onClick={() => reset()}
              style={{ height: 48, padding: "0 24px", border: 0, borderRadius: 6, background: "#0f4c81", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
            >
              Try again
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
