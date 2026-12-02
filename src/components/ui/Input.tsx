import { forwardRef } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/*
 * Fields are a 44px box (the hit area) with the visible 40px field drawn inside it: a 2px
 * transparent border, the background clipped to the padding box, and the 1px edge as an
 * inset ring. Labels sit above at 14/500; errors are red words under the field.
 */
const fieldBase =
  "block w-full min-h-11 rounded-[var(--radius-inner)] border-2 border-transparent bg-[var(--raised)] bg-clip-padding px-3 py-2 text-sm text-[var(--text)] outline-none transition-[box-shadow] duration-[var(--t-ui)] ease-[var(--ease-out)] placeholder:text-[var(--faint)] disabled:cursor-not-allowed disabled:opacity-60";
const fieldIdle =
  "shadow-[inset_0_0_0_1px_var(--control)] hover:shadow-[inset_0_0_0_1px_var(--control-strong)] focus:shadow-[inset_0_0_0_2px_var(--text)]";
const fieldError = "shadow-[inset_0_0_0_1px_var(--negative)] focus:shadow-[inset_0_0_0_2px_var(--negative)]";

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

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & { wrapperClassName?: string; error?: boolean };

/** A native select styled to the sheet: no browser chrome, a 16px chevron in muted ink. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, wrapperClassName, error, ...props }, ref) => (
    <span className={cn("relative block min-w-0", wrapperClassName)}>
      <select ref={ref} aria-invalid={error || undefined} className={fieldClasses(error, cn("appearance-none pr-9", className))} {...props} />
      <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
    </span>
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
    <label className={cn("mb-2 block text-sm font-medium text-[var(--text)]", className)} {...props}>
      {children}
    </label>
  );
}

/** Red words under a field. */
export function FieldError({ children, id }: { children?: React.ReactNode; id?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-2 text-xs text-[var(--negative)]">
      {children}
    </p>
  );
}
