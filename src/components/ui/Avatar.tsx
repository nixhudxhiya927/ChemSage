import { cn } from "@/lib/utils";

/** Kept for older call sites: people no longer carry a colour, so every seed maps to ink. */
export function pigmentFor(seed: string) {
  void seed;
  return "var(--pill-neutral-ink)";
}

export function initialsOf(name?: string | null) {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface AvatarProps {
  name?: string | null;
  src?: string | null;
  size?: number;
  /** Shows a presence dot when defined */
  online?: boolean;
  className?: string;
}

/**
 * A person as initials on a pale neutral disc, or their uploaded photo cropped to a circle.
 * No per-person tints: identity stays neutral (brand image direction).
 */
export function Avatar({ name, src, size = 36, online, className }: AvatarProps) {
  return (
    <span className={cn("relative inline-flex shrink-0", className)} style={{ width: size, height: size }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full rounded-full object-cover" />
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            "flex h-full w-full items-center justify-center rounded-full bg-[var(--pill-neutral-bg)] font-medium text-[var(--pill-neutral-ink)]",
            size >= 64 ? "text-2xl" : size >= 40 ? "text-sm" : "text-xs",
          )}
        >
          {initialsOf(name)}
        </span>
      )}
      {online ? (
        <span
          title="Online"
          className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[var(--positive)] ring-2 ring-[var(--ground)]"
        />
      ) : null}
    </span>
  );
}
