"use client";

import { forwardRef, useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input, fieldClasses } from "@/components/ui/Input";
import { cn } from "@/lib/utils";

/** Title block shared by the sign-in, sign-up and reset screens. */
export function AuthHeading({ title, description, eyebrow }: { title: string; description: React.ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-9">
      {eyebrow ? <p className="text-overline mb-3 text-[var(--accent)]">{eyebrow}</p> : null}
      <h1 className="font-display text-[2.25rem] font-bold leading-[1.05]">{title}</h1>
      <p className="mt-3 text-[0.9375rem] leading-relaxed text-[var(--fg-muted)]">{description}</p>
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
      <div className="mb-2 flex items-center justify-between gap-3">
        <label htmlFor={fieldId} className="text-sm font-medium text-[var(--fg-default)]">
          {label}
        </label>
        {aside}
      </div>
      <Input ref={ref} id={fieldId} className={cn("h-11", className)} aria-describedby={hint ? `${fieldId}-hint` : undefined} {...props} />
      {hint ? (
        <p id={`${fieldId}-hint`} className="mt-2 text-sm text-[var(--fg-muted)]">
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
      <div className="mb-2 flex items-center justify-between gap-3">
        <label htmlFor={fieldId} className="text-sm font-medium text-[var(--fg-default)]">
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
      {hint ? <p className="mt-2 text-sm text-[var(--fg-muted)]">{hint}</p> : null}
    </div>
  );
}

/** Shown on auth screens when the app runs without a Supabase project. */
export function DemoNotice({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-6 border-l-2 border-[var(--fg-default)] pl-3 text-sm leading-relaxed text-[var(--fg-muted)]">{children}</p>
  );
}
