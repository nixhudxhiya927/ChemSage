import { forwardRef } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "danger-ghost" | "text";
type Size = "sm" | "md" | "lg";

/*
 * Every button is a 44px box (the hit area). The visible pill is drawn inside it with a
 * transparent border and background-clip, so a "38px" button looks 38px and still takes a
 * 44px tap. The secondary edge is an inset ring on the visible pill, not a border.
 */
const base =
  "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-full border-transparent bg-clip-padding font-medium transition-[background-color,box-shadow,color,transform] duration-[var(--t-ui)] ease-[var(--ease-out)] active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50 aria-disabled:opacity-50";

const variants: Record<Variant, string> = {
  primary: "bg-[var(--primary)] text-[var(--primary-ink)] hover:bg-[var(--primary-hover)]",
  secondary:
    "bg-[var(--ground)] text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)] hover:bg-[var(--hover)] hover:shadow-[inset_0_0_0_1px_var(--control-strong)]",
  ghost: "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]",
  danger: "bg-[var(--negative)] text-[var(--primary-ink)] hover:brightness-110",
  "danger-ghost": "text-[var(--negative)] hover:bg-[var(--pill-negative-bg)]",
  text: "rounded-none px-0 text-[var(--text)] underline-offset-4 hover:underline",
};

const sizes: Record<Size, string> = {
  // visible 32px
  sm: "min-h-11 min-w-11 border-[6px] px-3 text-sm",
  // visible 38px: the sheet's control height
  md: "min-h-11 min-w-11 border-[3px] px-4 text-sm",
  // visible 44px
  lg: "min-h-11 min-w-11 border-0 px-6 text-sm",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  block,
  className,
}: { variant?: Variant; size?: Size; block?: boolean; className?: string } = {}) {
  return cn(base, sizes[size], variants[variant], variant === "text" && "border-0", block && "w-full", className);
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  block?: boolean;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant, size, block, loading, className, children, disabled, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, block, className })}
      {...props}
    >
      {loading ? (
        <span className="animate-spinner h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent motion-reduce:hidden" aria-hidden="true" />
      ) : null}
      {children}
    </button>
  ),
);
Button.displayName = "Button";

interface ButtonLinkProps extends React.ComponentProps<typeof Link> {
  variant?: Variant;
  size?: Size;
  block?: boolean;
}

export function ButtonLink({ variant, size, block, className, ...props }: ButtonLinkProps) {
  return <Link className={buttonClasses({ variant, size, block, className })} {...props} />;
}

/**
 * Round icon-only button: a 44px box with a 36px (md) or 32px (sm) circle drawn inside.
 * Always pass `aria-label`.
 */
export const IconButton = forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { size?: "sm" | "md"; tone?: "default" | "danger" }
>(({ className, size = "md", tone = "default", type = "button", ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    className={cn(
      "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-transparent bg-clip-padding text-[var(--muted)] transition-[background-color,color,transform] duration-[var(--t-ui)] ease-[var(--ease-out)] active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50",
      size === "sm" ? "border-[6px]" : "border-4",
      tone === "danger"
        ? "hover:bg-[var(--pill-negative-bg)] hover:text-[var(--negative)]"
        : "hover:bg-[var(--hover)] hover:text-[var(--text)]",
      className,
    )}
    {...props}
  />
));
IconButton.displayName = "IconButton";
