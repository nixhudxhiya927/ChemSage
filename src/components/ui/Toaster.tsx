"use client";

import { Toaster as SonnerToaster } from "sonner";
import { useTheme } from "@/components/theme/ThemeToggle";

/** Toast host, styled with the design tokens and following the app theme. */
export function Toaster() {
  const [theme] = useTheme();
  return (
    <SonnerToaster
      theme={theme}
      position="bottom-right"
      offset={20}
      mobileOffset={{ bottom: 84 }}
      closeButton
      toastOptions={{
        style: {
          background: "var(--bg-overlay)",
          color: "var(--fg-default)",
          border: "1px solid var(--border-default)",
          borderRadius: "var(--radius-lg)",
          boxShadow: "var(--elev-lg)",
          fontFamily: "var(--font-sans)",
        },
      }}
    />
  );
}
