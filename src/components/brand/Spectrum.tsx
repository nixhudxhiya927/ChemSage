import { cn } from "@/lib/utils";

/** Indeterminate progress: a short ink bar sweeping across a hairline. */
export function SpectrumLoader({ className }: { className?: string }) {
  return (
    <div role="progressbar" aria-label="Loading" className={cn("relative h-[2px] w-full overflow-hidden rounded-full bg-[var(--tint-3)]", className)}>
      <span className="animate-spectrum-scan absolute inset-y-0 left-0 w-1/4 rounded-full bg-[var(--fg-default)]" />
    </div>
  );
}
