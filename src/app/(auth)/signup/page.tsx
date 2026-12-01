"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeft, BadgeCheck, Clock } from "lucide-react";
import { AuthHeading, DemoNotice, Field, PasswordField } from "@/components/auth/AuthFields";
import { Button, ButtonLink } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/Feedback";
import { createClientComponentClient, isDemoMode } from "@/lib/supabase";
import { extractRollNo, parseRollNo, normalizeEmail } from "@/lib/rollno";

const supabase = createClientComponentClient();

export default function SignupPage() {
  const [form, setForm] = useState({ name: "", email: "", password: "", confirmPassword: "" });
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<React.ReactNode | null>(null);

  // Read the roll number as it is typed, so the student sees what we understood
  const parsedRoll = useMemo(() => {
    if (!form.email.trim()) return null;
    try {
      return parseRollNo(extractRollNo(normalizeEmail(form.email)));
    } catch {
      return null;
    }
  }, [form.email]);

  if (success) {
    return (
      <div className="animate-scale-in text-center">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--success-border)] bg-[var(--success-muted)] text-[var(--success)]">
          <Clock size={22} />
        </div>
        <h1 className="font-display text-[1.75rem] font-bold leading-tight">Request received</h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--fg-muted)]">
          Your account is created and waiting for a student admin to approve it. You can sign in as soon as that&apos;s done.
        </p>
        <ButtonLink href="/login" size="lg" block className="mt-7">
          Back to sign in
        </ButtonLink>
      </div>
    );
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (form.password.length < 8) throw new Error("Password must be at least 8 characters.");
      if (form.password !== form.confirmPassword) throw new Error("The two passwords don't match.");

      const normalizedEmail = normalizeEmail(form.email);
      const rollNo = extractRollNo(normalizedEmail);
      const parsed = parseRollNo(rollNo);

      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalizedEmail,
          password: form.password,
          name: form.name,
          rollNo,
          programme: parsed.programme,
          batch_year: parsed.batch_year,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        const signInLink = (
          <Link href="/login" className="font-semibold underline underline-offset-2">
            Sign in instead
          </Link>
        );
        if (res.status === 409) {
          setError(<span>{data.error} {signInLink}</span>);
          return;
        }
        if (data.error?.toLowerCase().includes("already registered") || data.error?.toLowerCase().includes("already exists")) {
          setError(<span>This roll number is already registered. {signInLink}</span>);
          return;
        }
        throw new Error(data.error || "Failed to request access.");
      }

      await supabase.auth.signOut();
      setSuccess(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to request access.");
    } finally {
      setLoading(false);
    }
  };

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: e.target.value }));

  return (
    <div className="animate-fade-in">
      <Link
        href="/login"
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fg-muted)] transition-colors hover:text-[var(--fg-default)]"
      >
        <ArrowLeft size={14} /> Back to sign in
      </Link>

      <AuthHeading
        eyebrow="New account"
        title="Request access"
        description="Tell us who you are. A student admin approves every new account before it can sign in."
      />

      {isDemoMode ? (
        <DemoNotice>
          Sign-up is switched off in demo mode.{" "}
          <Link href="/login" className="underline underline-offset-2">
            Sign in
          </Link>{" "}
          with any details to explore.
        </DemoNotice>
      ) : null}

      <form className="space-y-4" onSubmit={handleSubmit}>
        <Field label="Full name" type="text" name="name" autoComplete="name" value={form.name} onChange={set("name")} placeholder="As on your ID card" required />

        <Field
          label="IITM email or roll number"
          type="text"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={form.email}
          onChange={set("email")}
          placeholder="CY25B013"
          required
          hint={
            parsedRoll ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--success)]">
                <BadgeCheck size={13} />
                <span className="text-mono">{parsedRoll.roll_no}</span> · {parsedRoll.programme} · batch of {parsedRoll.batch_year}
              </span>
            ) : (
              "Format: CY + year + B, S or D + three digits."
            )
          }
        />

        <PasswordField label="Password" name="new-password" autoComplete="new-password" value={form.password} onChange={set("password")} required minLength={8} hint="At least 8 characters." />
        <PasswordField label="Confirm password" name="confirm-password" autoComplete="new-password" value={form.confirmPassword} onChange={set("confirmPassword")} required minLength={8} />

        <InlineAlert message={error} />

        <Button type="submit" size="lg" block loading={loading} disabled={isDemoMode}>
          {loading ? "Submitting…" : "Request access"}
        </Button>
      </form>

      <p className="mt-6 text-center text-[0.8125rem] text-[var(--fg-muted)]">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-[var(--accent)] hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
