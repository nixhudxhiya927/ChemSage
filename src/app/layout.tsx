import type { Metadata, Viewport } from "next";
import "./globals.css";
import "katex/dist/katex.min.css";
import { AuthProvider } from "@/providers/AuthProvider";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { Toaster } from "@/components/ui/Toaster";

// Instrument Sans and Instrument Serif load from the local files in ./fonts through the
// @font-face rules in globals.css, so their family names stay exactly as published.

export const metadata: Metadata = {
  title: {
    default: "ChemSAGE, IIT Madras Chemistry workspace",
    template: "%s, ChemSAGE",
  },
  description:
    "Notes, past papers, the batch timetable, deadlines and study circles for IIT Madras Chemistry students, private to the department.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f1f1ef" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Sets data-theme before first paint so there is no light/dark flash */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-[var(--ground)] text-[var(--text)] antialiased" suppressHydrationWarning>
        <AuthProvider>{children}</AuthProvider>
        <Toaster />
      </body>
    </html>
  );
}
