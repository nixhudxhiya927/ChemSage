import { Skeleton } from "@/components/ui/Feedback";
import { cn } from "@/lib/utils";

/** A row card at its real 63px size, with grey bars where the words will be. */
export function RowSkeleton({ leading, trailing }: { leading?: "disc" | "glyph"; trailing?: boolean }) {
  return (
    <div className="row-card" aria-hidden="true">
      {leading === "disc" ? <span className="size-8 shrink-0 rounded-full bg-[var(--rule)]" /> : null}
      {leading === "glyph" ? <Skeleton className="size-4 shrink-0" /> : null}
      <div className="min-w-0 flex-1">
        <Skeleton className="h-3.5 w-3/5" />
        <Skeleton className="mt-2 h-3 w-2/5" />
      </div>
      {trailing ? <Skeleton className="h-3 w-12 shrink-0" /> : null}
    </div>
  );
}

export function RowsSkeleton({ count, leading, trailing, label }: { count: number; leading?: "disc" | "glyph"; trailing?: boolean; label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-2">
      {Array.from({ length: count }, (_, index) => (
        <RowSkeleton key={index} leading={leading} trailing={trailing} />
      ))}
    </div>
  );
}

/** The frame of a figure tile (the same size and fill as FigureTile), for its loading and error states. */
export function TileFrame({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-28 flex-col rounded-[var(--radius-card)] bg-[var(--surface)] p-4 sm:min-h-32", className)}>
      <span className="text-xs text-[var(--muted)]">{label}</span>
      {children}
    </div>
  );
}
