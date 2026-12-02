"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "@/components/theme/ThemeToggle";
import { Segmented } from "@/components/ui/Kit";
import type { Theme } from "@/lib/theme";
import { SavedStamp, SettingsSection, SettingsStack } from "./parts";

const THEMES: Array<{ value: Theme; label: string }> = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const STAMP_MS = 2000;

/**
 * Settings: how ChemSAGE looks for this person. The theme is a segmented control that
 * applies and saves itself at once, confirmed by a quiet "Saved"; no Save button here.
 */
export default function SettingsTab() {
  const [theme, setTheme] = useTheme();
  const [stamp, setStamp] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  const choose = (next: Theme) => {
    if (next === theme) return;
    setTheme(next);
    setStamp(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStamp(false), STAMP_MS);
  };

  return (
    <SettingsStack>
      <SettingsSection title="Theme" summary={`${theme === "dark" ? "Dark" : "Light"}, saved on this device.`}>
        <p className="mb-2 text-sm font-medium text-[var(--text)]">
          Appearance
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented label="Theme" options={THEMES} value={theme} onChange={choose} />
          <SavedStamp show={stamp} />
        </div>
        <p className="mt-2 text-xs text-[var(--muted)]">Applies at once. Ctrl K, then Theme, switches it from anywhere.</p>
      </SettingsSection>
    </SettingsStack>
  );
}
