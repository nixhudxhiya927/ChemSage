import { forwardRef } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "danger-ghost";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] font-semibold transition-[background-color,border-color,color,transform] duration-[var(--duration-default)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";

const variants: Record<Variant, string> = {
  primary: "bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]",
  secondary:
    "border border-[var(--border-default)] bg-[var(--bg-raised)] text-[var(--fg-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]",
  ghost: "text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]",
  danger: "bg-[var(--error-solid)] text-[var(--on-solid)] hover:brightness-110",
  "danger-ghost": "text-[var(--error)] hover:bg-[var(--error-muted)]",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-10 px-4 text-[0.8125rem]",
  lg: "h-12 px-6 text-sm",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  block,
  className,
}: { variant?: Variant; size?: Size; block?: boolean; className?: string } = {}) {
  return cn(base, variants[variant], sizes[size], block && "w-full", className);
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
        <span className="animate-spinner h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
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

/** Square icon-only button. Always pass `aria-label`. */
export const IconButton = forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { size?: "sm" | "md"; tone?: "default" | "danger" }
>(({ className, size = "md", tone = "default", type = "button", ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    className={cn(
      "inline-flex shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-muted)] transition-colors disabled:pointer-events-none disabled:opacity-50",
      size === "sm" ? "h-7 w-7" : "h-9 w-9",
      tone === "danger"
        ? "hover:bg-[var(--error-muted)] hover:text-[var(--error)]"
        : "hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]",
      className,
    )}
    {...props}
  />
));
IconButton.displayName = "IconButton";
