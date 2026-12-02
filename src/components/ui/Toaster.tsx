"use client";

import { Toaster as SonnerToaster } from "sonner";
import { useTheme } from "@/components/theme/ThemeToggle";

/** Toast host: the overlay surface, the soft floating shadow, Instrument Sans. Toasts name the change and offer Undo. */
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
          background: "var(--overlay)",
          color: "var(--text)",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius-inner)",
          boxShadow: "var(--elev-lg)",
          fontFamily: "var(--font)",
          fontSize: "var(--fs-body)",
        },
      }}
    />
  );
}
