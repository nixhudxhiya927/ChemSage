import { cn } from "@/lib/utils";

/**
 * ChemSAGE's emission spectrum: one line per module, in that module's pigment.
 * Positions are fixed so the strip reads as the same "element" everywhere.
 */
const LINES: Array<{ at: number; width: number; color: string }> = [
  { at: 6, width: 3, color: "var(--mod-hub)" },
  { at: 19, width: 2, color: "var(--mod-schedule)" },
  { at: 27, width: 5, color: "var(--mod-dashboard)" },
  { at: 44, width: 3, color: "var(--mod-vault)" },
  { at: 58, width: 2, color: "var(--mod-tasks)" },
  { at: 71, width: 6, color: "var(--highlight)" },
  { at: 83, width: 3, color: "var(--mod-archive)" },
  { at: 93, width: 2, color: "var(--mod-groups)" },
];

export function Spectrum({ className, height = 10 }: { className?: string; height?: number }) {
  return (
    <div
      aria-hidden="true"
      className={cn("relative w-full overflow-hidden rounded-[2px] bg-[var(--tint-2)]", className)}
      style={{ height }}
    >
      {LINES.map((line) => (
        <span
          key={line.at}
          className="absolute inset-y-0"
          style={{ left: `${line.at}%`, width: line.width, background: line.color }}
        />
      ))}
    </div>
  );
}

/** Indeterminate progress: a highlighter band sweeping across the spectrum. */
export function SpectrumLoader({ className }: { className?: string }) {
  return (
    <div
      role="progressbar"
      aria-label="Loading"
      className={cn("relative h-[3px] w-full overflow-hidden rounded-full bg-[var(--tint-3)]", className)}
    >
      <span className="animate-spectrum-scan absolute inset-y-0 left-0 w-1/4 rounded-full bg-[var(--accent)]" />
    </div>
  );
}
