"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AuthHeading, AuthLine, AuthLinks, DemoLine, Field, FormError, PasswordField } from "@/components/auth/AuthFields";
import { Button, ButtonLink } from "@/components/ui/Button";
import { createClientComponentClient, isDemoMode } from "@/lib/supabase";
import { extractRollNo, parseRollNo, normalizeEmail } from "@/lib/rollno";

const supabase = createClientComponentClient();
const MIN_PASSWORD = 8;

type FormState = { name: string; email: string; password: string; confirmPassword: string };
type Errors = Partial<Record<keyof FormState | "form", string>>;

/** Reads the roll number out of whatever was typed, or says what is wrong with it. */
function readRoll(value: string) {
  try {
    const email = normalizeEmail(value);
    const rollNo = extractRollNo(email);
    return { email, rollNo, parsed: parseRollNo(rollNo), problem: null };
  } catch {
    return { email: "", rollNo: "", parsed: null, problem: "Enter your smail address or a roll number like CY25B013." };
  }
}

export default function SignupPage() {
  const [form, setForm] = useState<FormState>({ name: "", email: "", password: "", confirmPassword: "" });
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const doneRef = useRef<HTMLHeadingElement>(null);

  // Read the roll number as it is typed, so the student sees what we understood
  const parsedRoll = useMemo(() => (form.email.trim() ? readRoll(form.email).parsed : null), [form.email]);

  useEffect(() => {
    if (success) doneRef.current?.focus();
  }, [success]);

  if (success) {
    return (
      <>
        <AuthHeading ref={doneRef} title="Waiting for approval">
          <AuthLine>A student admin checks your roll number, and you can sign in once approved.</AuthLine>
        </AuthHeading>
        <ButtonLink href="/login" variant="secondary" block>
          Back to sign in
        </ButtonLink>
      </>
    );
  }

  const validate = (): Errors => {
    const next: Errors = {};
    if (!form.name.trim()) next.name = "Enter your full name.";
    if (!form.email.trim()) next.email = "Enter your roll number.";
    else if (readRoll(form.email).problem) next.email = readRoll(form.email).problem ?? undefined;
    if (form.password.length < MIN_PASSWORD) next.password = `Use at least ${MIN_PASSWORD} characters.`;
    if (!next.password && form.password !== form.confirmPassword) next.confirmPassword = "Passwords don't match.";
    return next;
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = validate();
    if (Object.keys(found).length) {
      setErrors(found);
      const first = (["name", "email", "password", "confirmPassword"] as const).find((key) => found[key]);
      if (first) event.currentTarget.querySelector<HTMLInputElement>(`[data-field="${first}"]`)?.focus();
      return;
    }

    setLoading(true);
    setErrors({});

    try {
      const { email, rollNo, parsed } = readRoll(form.email);
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password: form.password,
          name: form.name,
          rollNo,
          programme: parsed?.programme,
          batch_year: parsed?.batch_year,
        }),
      });

      const data: { error?: string } = await res.json().catch(() => ({}));

      if (!res.ok) {
        const message = data.error ?? "";
        if (res.status === 409) {
          setErrors({ form: message || "This roll number is already registered. Sign in instead." });
          return;
        }
        if (message.toLowerCase().includes("already registered") || message.toLowerCase().includes("already exists")) {
          setErrors({ form: "This roll number is already registered. Sign in instead." });
          return;
        }
        throw new Error(message || "Couldn't send the request. Try again.");
      }

      await supabase.auth.signOut();
      setSuccess(true);
    } catch (caught) {
      setErrors({ form: caught instanceof Error ? caught.message : "Couldn't send the request. Try again." });
    } finally {
      setLoading(false);
    }
  };

  const set = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setForm((current) => ({ ...current, [key]: value }));
    // A corrected field drops its own red words
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  return (
    <>
      <AuthHeading title="Request access">
        <AuthLine>A student admin checks your roll number before you can sign in.</AuthLine>
      </AuthHeading>

      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <Field
          label="Full name"
          type="text"
          name="name"
          data-field="name"
          autoComplete="name"
          value={form.name}
          onChange={set("name")}
          placeholder="As on your ID card"
          error={errors.name}
          required
          autoFocus
        />

        <Field
          label="IITM email or roll number"
          type="text"
          name="username"
          data-field="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={form.email}
          onChange={set("email")}
          placeholder="CY25B013"
          error={errors.email}
          required
          hint={
            parsedRoll
              ? `Read as ${parsedRoll.roll_no}, ${parsedRoll.programme}, batch of ${parsedRoll.batch_year}.`
              : "CY, the year, B, S or D, then three digits."
          }
        />

        <PasswordField
          label="Password"
          name="new-password"
          data-field="password"
          autoComplete="new-password"
          value={form.password}
          onChange={set("password")}
          error={errors.password}
          required
          minLength={MIN_PASSWORD}
          hint={`At least ${MIN_PASSWORD} characters.`}
        />
        <PasswordField
          label="Confirm password"
          name="confirm-password"
          data-field="confirmPassword"
          autoComplete="new-password"
          value={form.confirmPassword}
          onChange={set("confirmPassword")}
          error={errors.confirmPassword}
          required
          minLength={MIN_PASSWORD}
        />

        <FormError>{errors.form}</FormError>

        <Button type="submit" variant="primary" block loading={loading} disabled={isDemoMode}>
          {loading ? "Sending" : "Request access"}
        </Button>
      </form>

      <AuthLinks>
        <Link href="/login" className="text-link text-sm">
          Sign in
        </Link>
      </AuthLinks>

      {isDemoMode ? <DemoLine>Demo mode: requests are switched off. Sign in with any details instead.</DemoLine> : null}
    </>
  );
}
