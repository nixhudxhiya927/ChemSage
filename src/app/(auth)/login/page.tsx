"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthHeading, AuthLinks, DemoLine, Field, FormError, FormStatus, PasswordField } from "@/components/auth/AuthFields";
import { Button } from "@/components/ui/Button";
import { createClientComponentClient, isDemoMode } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";
import { normalizeEmail } from "@/lib/rollno";

const supabase = createClientComponentClient();

/**
 * Only pages on this site are honoured, so `?next=` can't send people elsewhere. A browser
 * reads "//host" and "/\host" as another site, so the path is resolved the way the browser
 * resolves it and its origin compared.
 */
function nextDestination() {
  const next = new URLSearchParams(window.location.search).get("next");
  if (!next || !/^\/(?![/\\])/.test(next)) return "/dashboard";
  try {
    const url = new URL(next, window.location.origin);
    return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : "/dashboard";
  } catch {
    return "/dashboard";
  }
}

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const router = useRouter();
  const { refreshProfile } = useAuth();

  const stop = (message: string | null, isPending = false) => {
    setError(message);
    setPending(isPending);
    setLoading(false);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setPending(false);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password });

      if (signInError) {
        stop(signInError.message.toLowerCase().includes("invalid login credentials") ? "That roll number and password don't match." : signInError.message);
        return;
      }

      const profile = await refreshProfile();
      if (!profile) {
        await supabase.auth.signOut();
        stop("No active account matches this roll number. Your request may have been declined.");
        return;
      }

      if (profile.status === "pending") {
        await supabase.auth.signOut();
        stop(null, true);
        return;
      }

      if (profile.status === "banned") {
        await supabase.auth.signOut();
        stop("This account is disabled. Contact the department admins if you think this is a mistake.");
        return;
      }

      // Stays busy until the workspace takes over
      router.replace(nextDestination());
    } catch {
      stop("Couldn't reach ChemSAGE. Check your connection and try again.");
    }
  };

  return (
    <>
      <AuthHeading title="Sign in" />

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
        />

        {pending ? (
          <FormStatus title="Your account is waiting for approval.">You can sign in once a student admin approves it.</FormStatus>
        ) : null}
        <FormError>{error}</FormError>

        <Button type="submit" variant="primary" block loading={loading} disabled={!email.trim() || !password}>
          {loading ? "Signing in" : "Sign in"}
        </Button>
      </form>

      <AuthLinks>
        <Link href="/forgot-password" className="text-link text-sm">
          Forgot password
        </Link>
        <Link href="/signup" className="text-link text-sm">
          Request access
        </Link>
      </AuthLinks>

      {isDemoMode ? <DemoLine>Demo mode: any roll number and password opens the sample workspace.</DemoLine> : null}
    </>
  );
}
