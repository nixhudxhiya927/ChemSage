import { cn } from "@/lib/utils";

/**
 * The ChemSAGE mark: a benzene ring. The hexagon is the carbon skeleton and
 * the inner circle is the delocalised ring every chemist draws.
 */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <path
        d="M16 2.6 27.6 9.3v13.4L16 29.4 4.4 22.7V9.3L16 2.6Z"
        fill="var(--logo-fill)"
        stroke="var(--logo-fill)"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="16" r="6.1" stroke="var(--logo-ring)" strokeWidth="2.6" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-display text-[1.1875rem] font-semibold leading-none tracking-tight text-[var(--fg-default)]", className)}>
      Chem<span className="font-bold">SAGE</span>
    </span>
  );
}

export function Logo({ size = 28, className, subtitle }: { size?: number; className?: string; subtitle?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      <span className="flex flex-col">
        <Wordmark />
        {subtitle ? <span className="text-overline mt-1 text-[0.625rem] text-[var(--fg-faint)]">{subtitle}</span> : null}
      </span>
    </span>
  );
}
