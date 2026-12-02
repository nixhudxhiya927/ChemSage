import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/providers/AuthProvider";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { Toaster } from "@/components/ui/Toaster";

// Text is set in the platform's own UI font (see --font in app-kit.css), so nothing loads.

export const metadata: Metadata = {
  title: {
    default: "ChemSAGE: past papers and notes for IIT Madras Chemistry",
    template: "%s, ChemSAGE",
  },
  description:
    "Past papers and notes, filed by semester and course, plus the class timetable and a directory of the department. Private to IIT Madras Chemistry.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0c" },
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
