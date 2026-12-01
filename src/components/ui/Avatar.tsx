import { cn } from "@/lib/utils";

const PIGMENTS = [
  "var(--mod-vault)",
  "var(--mod-archive)",
  "var(--mod-schedule)",
  "var(--mod-hub)",
  "var(--mod-groups)",
  "var(--mod-tasks)",
];

/** Stable pigment for a person, so the same name is always the same colour. */
export function pigmentFor(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return PIGMENTS[hash % PIGMENTS.length];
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

export function Avatar({ name, src, size = 36, online, className }: AvatarProps) {
  const color = pigmentFor(name || "?");
  return (
    <span className={cn("relative inline-flex shrink-0", className)} style={{ width: size, height: size }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full rounded-full object-cover" />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center rounded-full font-semibold"
          style={{
            color,
            background: `color-mix(in oklab, ${color} 16%, var(--bg-raised))`,
            fontSize: Math.max(10, Math.round(size * 0.38)),
          }}
        >
          {initialsOf(name)}
        </span>
      )}
      {online ? (
        <span
          title="Online"
          className="absolute bottom-0 right-0 rounded-full bg-[var(--success)] ring-2 ring-[var(--bg-raised)]"
          style={{ width: Math.max(8, size * 0.26), height: Math.max(8, size * 0.26) }}
        />
      ) : null}
    </span>
  );
}
