import { useId } from "react";
import { cn } from "@/lib/utils";

const STOPS = ["--brand-1", "--brand-2", "--brand-3", "--brand-4", "--brand-5"];

/**
 * The ChemSAGE mark: a benzene ring. The hexagon is the carbon skeleton, filled with the
 * brand gradient, and the white circle is the delocalised ring every chemist draws.
 */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  // Each mark carries its own gradient, so several on one page never share an id
  const id = `mark-${useId().replace(/[^\w-]/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className={cn("shrink-0", className)}>
      <defs>
        <linearGradient id={id} x1="0" y1="1" x2="1" y2="0">
          {STOPS.map((stop, index) => (
            <stop key={stop} offset={index / (STOPS.length - 1)} style={{ stopColor: `var(${stop})` }} />
          ))}
        </linearGradient>
      </defs>
      <path d="M16 2.6 27.6 9.3v13.4L16 29.4 4.4 22.7V9.3L16 2.6Z" fill={`url(#${id})`} stroke={`url(#${id})`} strokeWidth="2.4" strokeLinejoin="round" />
      <circle cx="16" cy="16" r="6.1" stroke="#ffffff" strokeWidth="2.6" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("text-[length:var(--fs-lead)] font-semibold leading-none text-[var(--text)]", className)}>ChemSAGE</span>;
}
