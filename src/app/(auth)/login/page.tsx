"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Clock, ShieldX } from "lucide-react";
import { AuthHeading, DemoNotice, Field, PasswordField } from "@/components/auth/AuthFields";
import { Button, ButtonLink } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/Feedback";
import { createClientComponentClient, isDemoMode } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";
import { normalizeEmail } from "@/lib/rollno";

const supabase = createClientComponentClient();

/** Only same-site paths are honoured, so `?next=` can't send people elsewhere. */
function nextDestination() {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<React.ReactNode | null>(null);
  const [pendingMessage, setPendingMessage] = useState(false);
  const [bannedMessage, setBannedMessage] = useState(false);
  const router = useRouter();
  const { refreshProfile } = useAuth();

  if (pendingMessage || bannedMessage) {
    return (
      <div className="animate-scale-in text-center">
        <div
          className={`mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] border ${
            pendingMessage
              ? "border-[var(--warning-border)] bg-[var(--warning-muted)] text-[var(--warning)]"
              : "border-[var(--error-border)] bg-[var(--error-muted)] text-[var(--error)]"
          }`}
        >
          {pendingMessage ? <Clock size={22} /> : <ShieldX size={22} />}
        </div>
        <h1 className="font-display text-[1.75rem] font-bold leading-tight">
          {pendingMessage ? "Approval pending" : "Account disabled"}
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--fg-muted)]">
          {pendingMessage
            ? "Your account is waiting for a student admin to approve it. Try again once you've been approved."
            : "This account was banned by an administrator. Contact the department admins if you believe this is a mistake."}
        </p>
        <Button
          variant="secondary"
          size="lg"
          block
          className="mt-7"
          onClick={() => {
            setPendingMessage(false);
            setBannedMessage(false);
            setError(null);
          }}
        >
          Back to sign in
        </Button>
      </div>
    );
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const normalizedEmail = normalizeEmail(email);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });

    if (signInError) {
      if (signInError.message.toLowerCase().includes("invalid login credentials")) {
        setError("That roll number and password don't match. Check both and try again.");
      } else {
        setError(signInError.message);
      }
      setLoading(false);
      return;
    }

    const profile = await refreshProfile();
    if (!profile) {
      setError(
        <span>
          No active account found. Your earlier request may have been rejected.{" "}
          <Link href="/signup" className="font-semibold underline underline-offset-2">
            Request access again
          </Link>
        </span>,
      );
      await supabase.auth.signOut();
      setLoading(false);
      return;
    }

    if (profile.status === "pending") {
      await supabase.auth.signOut();
      setPendingMessage(true);
      setLoading(false);
      return;
    }

    if (profile.status === "banned") {
      await supabase.auth.signOut();
      setBannedMessage(true);
      setLoading(false);
      return;
    }

    router.replace(nextDestination());
  };

  return (
    <div className="animate-fade-in">
      <AuthHeading
        eyebrow="Student sign-in"
        title="Welcome back"
        description="Sign in to your notes, timetable, past papers and study circles."
      />

      {isDemoMode ? (
        <DemoNotice>Demo mode: any roll number and password will open the sample workspace.</DemoNotice>
      ) : null}

      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <Field
          label="IITM email or roll number"
          type="text"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="CY25B013"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          hint="Your roll number is enough. We add @smail.iitm.ac.in for you."
          required
          autoFocus
        />

        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          aside={
            <Link href="/forgot-password" className="text-xs font-semibold text-[var(--accent)] hover:underline">
              Forgot password?
            </Link>
          }
        />

        <InlineAlert message={error} />

        <Button type="submit" size="lg" block loading={loading} disabled={!email.trim() || !password}>
          {loading ? "Signing in…" : "Sign in"}
          {!loading && <ArrowRight size={16} />}
        </Button>
      </form>

      <div className="my-6 flex items-center gap-3">
        <span className="h-px flex-1 bg-[var(--border-default)]" />
        <span className="text-overline text-[0.625rem] text-[var(--fg-faint)]">New to ChemSAGE?</span>
        <span className="h-px flex-1 bg-[var(--border-default)]" />
      </div>

      <ButtonLink href="/signup" variant="secondary" size="lg" block>
        Request access
      </ButtonLink>
    </div>
  );
}
