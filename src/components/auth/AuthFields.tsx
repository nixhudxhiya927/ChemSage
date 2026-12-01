"use client";

import { forwardRef, useId, useState } from "react";
import { Eye, EyeOff, FlaskConical } from "lucide-react";
import { Input, fieldClasses } from "@/components/ui/Input";
import { cn } from "@/lib/utils";

/** Title block shared by the sign-in, sign-up and reset screens. */
export function AuthHeading({ title, description, eyebrow }: { title: string; description: React.ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-7">
      {eyebrow ? <p className="text-overline mb-3 text-[var(--accent)]">{eyebrow}</p> : null}
      <h1 className="font-display text-[2rem] font-bold leading-none tracking-tight">{title}</h1>
      <p className="mt-2.5 text-sm leading-relaxed text-[var(--fg-muted)]">{description}</p>
    </div>
  );
}

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: React.ReactNode;
  /** Right-aligned element on the label row, e.g. a "Forgot password?" link */
  aside?: React.ReactNode;
}

export const Field = forwardRef<HTMLInputElement, FieldProps>(({ label, hint, aside, id, className, ...props }, ref) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor={fieldId} className="text-xs font-semibold text-[var(--fg-muted)]">
          {label}
        </label>
        {aside}
      </div>
      <Input ref={ref} id={fieldId} className={cn("h-11", className)} aria-describedby={hint ? `${fieldId}-hint` : undefined} {...props} />
      {hint ? (
        <p id={`${fieldId}-hint`} className="mt-1.5 text-xs text-[var(--fg-faint)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
Field.displayName = "Field";

export function PasswordField({ label, aside, hint, id, className, ...props }: FieldProps) {
  const [visible, setVisible] = useState(false);
  const generatedId = useId();
  const fieldId = id ?? generatedId;

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor={fieldId} className="text-xs font-semibold text-[var(--fg-muted)]">
          {label}
        </label>
        {aside}
      </div>
      <div className="relative">
        <input id={fieldId} type={visible ? "text" : "password"} className={fieldClasses(false, cn("h-11 pr-11", className))} {...props} />
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-faint)] transition-colors hover:text-[var(--fg-default)]"
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
      {hint ? <p className="mt-1.5 text-xs text-[var(--fg-faint)]">{hint}</p> : null}
    </div>
  );
}

/** Shown on auth screens when the app runs without a Supabase project. */
export function DemoNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-5 flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--warning-border)] bg-[var(--warning-muted)] px-3.5 py-2.5 text-[0.8125rem] font-medium leading-snug text-[var(--warning)]">
      <FlaskConical size={15} className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}
