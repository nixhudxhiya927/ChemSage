import { forwardRef } from "react";
import { cn } from "@/lib/utils";

const fieldBase =
  "w-full rounded-[var(--radius-md)] border bg-[var(--bg-raised)] px-3.5 py-2.5 text-[0.8125rem] font-medium text-[var(--fg-default)] outline-none transition-[border-color,box-shadow] duration-[var(--duration-default)] placeholder:font-normal placeholder:text-[var(--fg-faint)] disabled:cursor-not-allowed disabled:opacity-60";
const fieldIdle =
  "border-[var(--border-default)] hover:border-[var(--border-strong)] focus:border-[var(--accent)] focus:ring-[3px] focus:ring-[var(--accent-muted)]";
const fieldError = "border-[var(--error)] focus:border-[var(--error)] focus:ring-[3px] focus:ring-[var(--error-muted)]";

/** Shared classes for a text field, for the rare input that can't use <Input>. */
export function fieldClasses(error?: boolean, className?: string) {
  return cn(fieldBase, error ? fieldError : fieldIdle, className);
}

/* ═══ Input ══════════════════════════════════════════════════════════════════ */

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, error, ...props }, ref) => (
    <input ref={ref} aria-invalid={error || undefined} className={fieldClasses(error, className)} {...props} />
  ),
);
Input.displayName = "Input";

/* ═══ Select ═════════════════════════════════════════════════════════════════ */

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, ...props }, ref) => (
    <select ref={ref} className={fieldClasses(false, cn("pr-8", className))} {...props} />
  ),
);
Select.displayName = "Select";

/* ═══ Textarea ═══════════════════════════════════════════════════════════════ */

type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} className={fieldClasses(false, cn("resize-none", className))} {...props} />
  ),
);
Textarea.displayName = "Textarea";

/* ═══ Label ══════════════════════════════════════════════════════════════════ */

export function Label({ children, className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label className={cn("mb-1.5 block text-xs font-semibold text-[var(--fg-muted)]", className)} {...props}>
      {children}
    </label>
  );
}
