"use client";

import { forwardRef, useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { FieldError, Input, Label } from "@/components/ui/Input";
import { cn } from "@/lib/utils";

/*
 * The pieces every auth form is built from: the centred h1 with its small lines, fields
 * with a 14/500 label above and red words under, the form-level message above the submit,
 * and the row of text links below it, centred under a hairline.
 */

/** The form's one h1, centred, and the short lines under it. */
export const AuthHeading = forwardRef<HTMLHeadingElement, { title: string; children?: React.ReactNode }>(
  ({ title, children }, ref) => (
    <div className="mb-8 text-center">
      {/* tabIndex -1 so a finished form can move focus here when it swaps in place */}
      <h1 ref={ref} tabIndex={-1} className="text-h1 outline-none sm:text-[30px] sm:leading-9">
        {title}
      </h1>
      {children}
    </div>
  ),
);
AuthHeading.displayName = "AuthHeading";

/** "Step 1 of 2" under the h1, 12px muted. */
export function AuthStep({ step, of }: { step: number; of: number }) {
  return (
    <p className="text-caption mt-1.5 tabular">
      <span className="sr-only">Step </span>
      {step} of {of}
    </p>
  );
}

/** A 14px muted sentence under the h1. */
export function AuthLine({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-body mt-2", className)}>{children}</p>;
}

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  /** 12px muted help under the field; replaced by the error while there is one */
  hint?: React.ReactNode;
  /** Red words under the field */
  error?: string | null;
}

function describedBy(fieldId: string, hint: React.ReactNode, error?: string | null) {
  if (error) return `${fieldId}-error`;
  if (hint) return `${fieldId}-hint`;
  return undefined;
}

function Hint({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="text-caption mt-2">
      {children}
    </p>
  );
}

export const Field = forwardRef<HTMLInputElement, FieldProps>(({ label, hint, error, id, ...props }, ref) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return (
    <div>
      <Label htmlFor={fieldId}>{label}</Label>
      <Input ref={ref} id={fieldId} error={Boolean(error)} aria-describedby={describedBy(fieldId, hint, error)} {...props} />
      {error ? <FieldError id={`${fieldId}-error`}>{error}</FieldError> : hint ? <Hint id={`${fieldId}-hint`}>{hint}</Hint> : null}
    </div>
  );
});
Field.displayName = "Field";

/** A password field with a show toggle: a 44px icon button drawn over the field's right end. */
export const PasswordField = forwardRef<HTMLInputElement, Omit<FieldProps, "type">>(({ label, hint, error, id, className, ...props }, ref) => {
  const [visible, setVisible] = useState(false);
  const generatedId = useId();
  const fieldId = id ?? generatedId;

  return (
    <div>
      <Label htmlFor={fieldId}>{label}</Label>
      <div className="relative">
        <Input
          ref={ref}
          id={fieldId}
          type={visible ? "text" : "password"}
          error={Boolean(error)}
          aria-describedby={describedBy(fieldId, hint, error)}
          className={cn("pr-11", className)}
          {...props}
        />
        <IconButton
          onClick={() => setVisible((value) => !value)}
          aria-label="Show password"
          aria-pressed={visible}
          aria-controls={fieldId}
          className="absolute right-0 top-0"
        >
          {visible ? <EyeOff size={16} strokeWidth={1.5} aria-hidden="true" /> : <Eye size={16} strokeWidth={1.5} aria-hidden="true" />}
        </IconButton>
      </div>
      {error ? <FieldError id={`${fieldId}-error`}>{error}</FieldError> : hint ? <Hint id={`${fieldId}-hint`}>{hint}</Hint> : null}
    </div>
  );
});
PasswordField.displayName = "PasswordField";

/** A form-level failure: red words on a pale tint above the submit button. */
export function FormError({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="animate-fade-in rounded-[var(--radius-inner)] bg-[var(--pill-negative-bg)] px-3.5 py-2.5 text-sm text-[var(--pill-negative-ink)]">
      {children}
    </p>
  );
}

/** A form-level state that is not a failure, such as an account waiting for approval. */
export function FormStatus({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div role="status" className="animate-fade-in rounded-[var(--radius-inner)] bg-[var(--pill-accent-bg)] px-3.5 py-2.5 text-sm">
      <p className="text-[var(--text)]">{title}</p>
      {children ? <p className="mt-0.5 text-[var(--muted)]">{children}</p> : null}
    </div>
  );
}

/** The links under a form, 14px, each a 44px text link. */
export function AuthLinks({ children }: { children: React.ReactNode }) {
  return <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 border-t border-[var(--rule)] pt-3">{children}</div>;
}

/** Demo mode only: one 12px muted line at the foot of the form. */
export function DemoLine({ children }: { children: React.ReactNode }) {
  return <p className="text-caption mt-4 text-center">{children}</p>;
}
