"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, X, type LucideIcon } from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Feedback";
import { cn } from "@/lib/utils";

/* ═══ Settings two-column ════════════════════════════════════════════════════
 * A label column of 4 (a 16/500 title and a 14px muted summary of the current values)
 * beside an 8-column panel: --surface, radius 16, padding 16, no border. Sections are split
 * by a full-width 1px rule with 32px above and below. Under 880px of column the label
 * stacks above a full-width panel. Needs an `@container` ancestor.
 */
export function SettingsStack({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-col", className)}>{children}</div>;
}

export function SettingsSection({
  title,
  summary,
  children,
  bare,
}: {
  title: string;
  summary?: React.ReactNode;
  children: React.ReactNode;
  /** The panel's contents carry their own frame (a list of row cards still sits on the panel) */
  bare?: boolean;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="grid gap-x-4 gap-y-2 border-t border-[var(--border)] py-8 first:border-t-0 first:pt-0 last:pb-0 @min-[880px]:grid-cols-12"
    >
      <div className="min-w-0 @min-[880px]:col-span-4">
        <h2 id={id} className="text-base font-medium text-[var(--text)]">
          {title}
        </h2>
        {summary ? <p className="mt-1 text-sm text-[var(--muted)]">{summary}</p> : null}
      </div>
      <div className={cn("min-w-0 @min-[880px]:col-span-8", !bare && "rounded-[var(--radius-settings)] bg-[var(--surface)] p-4")}>{children}</div>
    </section>
  );
}

/** The panel's footer: red words for a failed save on the left, one Save changes on the right. */
export function SaveBar({
  dirty,
  saving,
  error,
  label = "Save changes",
  savingLabel = "Saving",
  leading,
}: {
  dirty: boolean;
  saving: boolean;
  error?: string | null;
  label?: string;
  savingLabel?: string;
  /** A secondary action at the left of the footer (a red Remove) */
  leading?: React.ReactNode;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
      {leading ? <div className="mr-auto">{leading}</div> : null}
      {error ? (
        <p role="alert" className={cn("text-sm text-[var(--negative)]", !leading && "mr-auto")}>
          {error}
        </p>
      ) : null}
      {/* Primary only on the panel with changes; disabled until a field changes */}
      <Button type="submit" variant={dirty ? "primary" : "secondary"} disabled={!dirty} loading={saving}>
        {saving ? savingLabel : label}
      </Button>
    </div>
  );
}

/** A labelled read-only value: label 14/500 above, the value as text. */
export function ReadOnlyField({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-sm font-medium text-[var(--text)]">{label}</dt>
      <dd className="mt-1 break-words text-sm text-[var(--muted)]">{children}</dd>
    </div>
  );
}

/** A password field with a 44px show/hide toggle drawn inside the field's right edge. */
export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  error,
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  error?: boolean;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={visible ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        error={error}
        aria-describedby={describedBy}
        className="pr-11"
      />
      <IconButton
        size="sm"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        className="absolute right-0 top-0"
      >
        {visible ? <EyeOff size={16} strokeWidth={1.5} aria-hidden="true" /> : <Eye size={16} strokeWidth={1.5} aria-hidden="true" />}
      </IconButton>
    </div>
  );
}

/**
 * A list of short values: type one and press Enter or Add. Each value is a chip whose
 * whole 44px box removes it.
 */
export function TagEditor({
  label,
  values,
  onChange,
  placeholder,
  max = 12,
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder: string;
  max?: number;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const value = draft.trim();
  const full = values.length >= max;
  const add = () => {
    if (!value || full) return;
    if (!values.some((item) => item.toLowerCase() === value.toLowerCase())) onChange([...values, value]);
    setDraft("");
  };

  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          value={draft}
          maxLength={60}
          disabled={full}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder={full ? `Up to ${max}` : placeholder}
        />
        <Button variant="secondary" onClick={add} disabled={!value || full}>
          Add
        </Button>
      </div>
      {values.length ? (
        <ul aria-label={label} className="-mx-1.5 mt-2 flex flex-wrap">
          {values.map((item) => (
            <li key={item}>
              <button
                type="button"
                className="chip text-[var(--text)]"
                aria-label={`Remove ${item}`}
                onClick={() => onChange(values.filter((other) => other !== item))}
              >
                {item}
                <X size={14} strokeWidth={1.5} aria-hidden="true" className="text-[var(--muted)]" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-[var(--muted)]">None yet.</p>
      )}
    </div>
  );
}

/**
 * A row card that opens something and carries one action of its own (a 44px icon button),
 * so the link and the button sit side by side instead of one inside the other.
 */
export function ActionRow({
  href,
  leading,
  title,
  meta,
  trailing,
  action,
  muted,
}: {
  href?: string;
  leading?: React.ReactNode;
  title: React.ReactNode;
  meta?: React.ReactNode;
  trailing?: React.ReactNode;
  action?: React.ReactNode;
  muted?: boolean;
}) {
  const body = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm font-medium", muted ? "text-[var(--muted)]" : "text-[var(--text)]")}>{title}</span>
        {meta ? <span className="block truncate text-xs text-[var(--muted)]">{meta}</span> : null}
      </span>
      {trailing}
    </>
  );
  const main = "flex min-w-0 flex-1 items-center gap-3 self-stretch";
  return (
    <div className={cn("row-card", action ? "pr-1" : undefined)} data-interactive={href ? "" : undefined}>
      {href ? (
        <Link href={href} className={cn(main, "-outline-offset-2! rounded-[var(--radius-inner)]")}>
          {body}
        </Link>
      ) : (
        <div className={main}>{body}</div>
      )}
      {action}
    </div>
  );
}

/** A 16px outline glyph in muted grey, for the leading slot of a row. */
export function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon size={16} strokeWidth={1.5} aria-hidden={true} className="shrink-0 text-[var(--muted)]" />;
}

/** Row cards at their real size while a list loads. */
export function RowSkeletons({ count = 3 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-2">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className="row-card">
          <Skeleton className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="mt-1.5 h-3 w-1/4" />
          </span>
          <Skeleton className="h-3 w-12" />
        </div>
      ))}
    </div>
  );
}

/** A quiet confirmation that a self-saving control took effect. */
export function SavedStamp({ show }: { show: boolean }) {
  return (
    <span role="status" aria-live="polite" className="text-xs text-[var(--muted)]">
      {show ? "Saved" : ""}
    </span>
  );
}
