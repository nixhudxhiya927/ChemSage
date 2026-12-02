"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorBlock, Skeleton } from "@/components/ui/Feedback";
import { FieldError, Label } from "@/components/ui/Input";
import { Missing } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { isDemoMode, supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { clockTime, longDate } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { PasswordInput, ReadOnlyField, SaveBar, SettingsSection, SettingsStack } from "./parts";

const MIN_LENGTH = 8;

interface Account {
  email: string | null;
  verified: boolean;
  lastSignIn: string | null;
}

/** "Wednesday 2 December, 9:12" */
const signedInAt = (iso: string) => `${longDate(new Date(iso))}, ${clockTime(iso)}`;

/**
 * Security: the sign-in email, the password (current, new of at least eight characters,
 * and its confirmation, with its own Change password), signing out here, and last, in red,
 * signing out on every device with a confirm that names the account.
 */
export default function SecurityTab({ profile }: { profile: Profile }) {
  const router = useRouter();
  const { signOut } = useAuth();
  const [account, setAccount] = useState<Account | null>(null);
  const [accountError, setAccountError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [signingOut, setSigningOut] = useState<"here" | "everywhere" | null>(null);
  const [confirmEverywhere, setConfirmEverywhere] = useState(false);

  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(
      ({ data, error }) => {
        if (!alive) return;
        if (error || !data.user) {
          setAccountError(true);
          return;
        }
        setAccount({
          email: data.user.email ?? null,
          // The sample account has no confirmation date; it stands in for a verified one
          verified: isDemoMode || Boolean(data.user.email_confirmed_at),
          lastSignIn: data.user.last_sign_in_at ?? null,
        });
      },
      () => {
        if (alive) setAccountError(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setAccountError(false);
    setAttempt((n) => n + 1);
  }, []);

  const signOutHere = async () => {
    setSigningOut("here");
    await signOut();
    router.push("/");
  };

  const signOutEverywhere = async () => {
    setSigningOut("everywhere");
    const { error } = await supabase.auth.signOut({ scope: "global" });
    if (error) {
      setSigningOut(null);
      setConfirmEverywhere(false);
      toast.error(`Couldn't sign out everywhere. ${error.message}`);
      return;
    }
    await signOut();
    router.push("/");
  };

  const accountName = profile.roll_no ? `${profile.name} (${profile.roll_no})` : profile.name;

  return (
    <SettingsStack>
      <SettingsSection
        title="Sign-in email"
        summary={account ? (account.email ? `${account.email}, ${account.verified ? "verified" : "not verified yet"}.` : "No email on this account.") : undefined}
      >
        {accountError && !account ? (
          <ErrorBlock what="your sign-in details" onRetry={retry} />
        ) : !account ? (
          <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2">
            <div>
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-2 h-4 w-56 max-w-full" />
            </div>
            <div>
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-2 h-4 w-40" />
            </div>
          </div>
        ) : (
          <dl className="grid gap-4 sm:grid-cols-2">
            <ReadOnlyField label="Email">
              <span className="flex flex-wrap items-center gap-2">
                {account.email ? <span className="break-all text-[var(--text)]">{account.email}</span> : <Missing label="No email" />}
                {account.email ? <Badge variant={account.verified ? "neutral" : "warning"}>{account.verified ? "Verified" : "Not verified"}</Badge> : null}
              </span>
            </ReadOnlyField>
            <ReadOnlyField label="Last signed in">
              {account.lastSignIn ? <span className="tabular text-[var(--text)]">{signedInAt(account.lastSignIn)}</span> : <Missing label="Not recorded" />}
            </ReadOnlyField>
          </dl>
        )}
      </SettingsSection>

      <PasswordSection email={account?.email ?? null} />

      <SettingsSection title="Sessions" summary="Signed in on this device.">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--muted)]">Signing out here keeps you signed in on your other devices.</p>
          <Button variant="secondary" onClick={() => void signOutHere()} loading={signingOut === "here"} disabled={signingOut !== null}>
            Sign out
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection title="Every device" summary="For a lost phone or a shared computer.">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--muted)]">Ends every session of this account, including this one.</p>
          <Button variant="danger-ghost" onClick={() => setConfirmEverywhere(true)} disabled={signingOut !== null}>
            Sign out everywhere
          </Button>
        </div>
      </SettingsSection>

      <ConfirmDialog
        open={confirmEverywhere}
        onClose={() => setConfirmEverywhere(false)}
        onConfirm={() => void signOutEverywhere()}
        loading={signingOut === "everywhere"}
        title={`Sign ${accountName} out everywhere?`}
        description="Every phone and computer signed in to this account is signed out, including this one. You sign in again with your password."
        confirmLabel="Sign out everywhere"
      />
    </SettingsStack>
  );
}

/**
 * The password panel: the current password is checked by signing in with it, then the new
 * one is set. Field errors are red words under their field; a failed change keeps the values.
 */
function PasswordSection({ email }: { email: string | null }) {
  const currentId = useId();
  const nextId = useId();
  const confirmId = useId();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty = Boolean(current && next && confirm);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty || saving) return;
    const found: typeof errors = {};
    if (next.length < MIN_LENGTH) found.next = `Use at least ${MIN_LENGTH} characters.`;
    else if (next === current) found.next = "Choose a password different from your current one.";
    if (confirm !== next) found.confirm = "The two new passwords don't match.";
    setErrors(found);
    setSaveError(null);
    if (Object.keys(found).length) return;
    if (!email) {
      setSaveError("This account has no email, so the password can't be checked.");
      return;
    }

    setSaving(true);
    const check = await supabase.auth.signInWithPassword({ email, password: current });
    if (check.error) {
      setSaving(false);
      setErrors({ current: "That isn't your current password." });
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: next });
    setSaving(false);
    if (error) {
      setSaveError(`Couldn't change it. ${error.message}`);
      return;
    }
    setCurrent("");
    setNext("");
    setConfirm("");
    toast("Changed your password.");
  };

  const field = (id: string, label: string, value: string, set: (value: string) => void, autoComplete: string, error?: string, hint?: string) => (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <PasswordInput
        id={id}
        value={value}
        autoComplete={autoComplete}
        error={Boolean(error)}
        describedBy={[hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined}
        onChange={(value) => {
          set(value);
          if (error) setErrors((all) => ({ ...all, [id === currentId ? "current" : id === nextId ? "next" : "confirm"]: undefined }));
        }}
      />
      {hint && !error ? (
        <p id={`${id}-hint`} className="mt-2 text-xs text-[var(--muted)]">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );

  return (
    <SettingsSection title="Password" summary={`At least ${MIN_LENGTH} characters. You stay signed in after changing it.`}>
      <form onSubmit={submit} noValidate>
        {/* Lets password managers pair the new password with the account */}
        <input type="text" name="username" autoComplete="username" value={email ?? ""} readOnly hidden />
        <div className="space-y-4">
          {field(currentId, "Current password", current, setCurrent, "current-password", errors.current)}
          {field(nextId, "New password", next, setNext, "new-password", errors.next, `At least ${MIN_LENGTH} characters.`)}
          {field(confirmId, "Confirm new password", confirm, setConfirm, "new-password", errors.confirm)}
        </div>
        <SaveBar dirty={dirty} saving={saving} error={saveError} label="Change password" savingLabel="Changing" />
      </form>
    </SettingsSection>
  );
}
