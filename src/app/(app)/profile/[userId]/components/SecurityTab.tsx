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
import { Laptop, Monitor, Smartphone, Tablet } from "lucide-react";
import type { DeviceSession, Profile } from "@/lib/types";
import { clockTime, longDate, shortDate, timeAgoInline } from "@/lib/utils";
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

/* ═══ Devices ═══════════════════════════════════════════════════════════════ */

type DeviceKind = "phone" | "tablet" | "computer" | "laptop";

/** "Chrome on Windows", from a browser's user-agent string. */
function describeDevice(agent: string | null): { label: string; kind: DeviceKind } {
  const ua = agent ?? "";
  if (!ua) return { label: "Unknown device", kind: "computer" };
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS/.test(ua)
          ? "Firefox"
          : /Chrome\/|CriOS/.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : /node|undici|supabase|okhttp|curl/i.test(ua)
                ? "An app or script"
                : "A browser";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /CrOS/.test(ua)
              ? "ChromeOS"
              : /Linux/.test(ua)
                ? "Linux"
                : null;
  const kind: DeviceKind = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? "tablet" : /iPhone|Mobile|Android/.test(ua) ? "phone" : /Macintosh|CrOS/.test(ua) ? "laptop" : "computer";
  return { label: os ? `${browser} on ${os}` : browser, kind };
}

const DEVICE_ICON = { phone: Smartphone, tablet: Tablet, laptop: Laptop, computer: Monitor };

/**
 * Where this account is signed in, like Google's device list: the browser and system, the
 * network address, when it signed in and when it was last used. Any other device can be
 * signed out on its own, or all of them at once.
 */
function DevicesSection({ onSignOutHere, busy }: { onSignOutHere: () => void; busy: boolean }) {
  const [state, setState] = useState<{ rows: DeviceSession[] | null; error: string | null }>({ rows: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const [ending, setEnding] = useState<string | null>(null);
  const [confirmOthers, setConfirmOthers] = useState(false);
  const [endingOthers, setEndingOthers] = useState(false);

  useEffect(() => {
    let alive = true;
    if (isDemoMode) {
      const agent = typeof navigator === "undefined" ? null : navigator.userAgent;
      const now = new Date().toISOString();
      void Promise.resolve().then(() => alive && setState({ rows: [{ id: "demo", created_at: now, last_active: now, user_agent: agent, ip: null, current: true }], error: null }));
      return () => {
        alive = false;
      };
    }
    void supabase.rpc("my_sessions").then(({ data, error }) => {
      if (!alive) return;
      if (error) setState({ rows: null, error: /my_sessions/.test(error.message) ? "The device list arrives with the next database update." : error.message });
      else setState({ rows: (data ?? []) as DeviceSession[], error: null });
    });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const endSession = async (session: DeviceSession) => {
    setEnding(session.id);
    const { error } = await supabase.rpc("revoke_my_session", { p_id: session.id });
    setEnding(null);
    if (error) return toast.error(`Couldn't sign that device out. ${error.message}`);
    setState((current) => ({ ...current, rows: current.rows?.filter((row) => row.id !== session.id) ?? null }));
    toast(`Signed out ${describeDevice(session.user_agent).label}.`, { description: "It has to sign in again with the password." });
  };

  const endOthers = async () => {
    setEndingOthers(true);
    const { error } = await supabase.auth.signOut({ scope: "others" });
    setEndingOthers(false);
    setConfirmOthers(false);
    if (error) return toast.error(`Couldn't sign out the other devices. ${error.message}`);
    toast("Signed out every other device.");
    setAttempt((n) => n + 1);
  };

  const others = state.rows?.filter((row) => !row.current).length ?? 0;

  return (
    <SettingsSection title="Where you're signed in" summary={state.rows ? `${state.rows.length} ${state.rows.length === 1 ? "device" : "devices"}.` : undefined}>
      {state.error ? (
        <p className="text-sm text-[var(--muted)]">{state.error}</p>
      ) : !state.rows ? (
        <div aria-hidden="true" className="space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : (
        <ul className="divide-y divide-[var(--rule)]">
          {state.rows.map((session) => {
            const device = describeDevice(session.user_agent);
            const Icon = DEVICE_ICON[device.kind];
            return (
              <li key={session.id} className="flex items-center gap-3 py-3 first:pt-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--muted)]">
                  <Icon size={19} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-[var(--text)]">
                    {device.label}
                    {session.current ? <Badge variant="neutral">This device</Badge> : null}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {session.current ? "Active now" : `Last active ${timeAgoInline(session.last_active)}`}
                    {` · signed in ${shortDate(session.created_at)}`}
                    {session.ip ? ` · ${session.ip}` : ""}
                  </p>
                </div>
                {session.current ? (
                  <Button variant="secondary" size="sm" onClick={onSignOutHere} loading={busy} disabled={busy}>
                    Sign out
                  </Button>
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => void endSession(session)} loading={ending === session.id} disabled={ending !== null}>
                    Sign out
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {others > 0 ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-3">
          <p className="text-sm text-[var(--muted)]">Don&apos;t recognise a device? Sign it out, then change your password.</p>
          <Button variant="secondary" onClick={() => setConfirmOthers(true)}>
            Sign out all other devices
          </Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={confirmOthers}
        onClose={() => setConfirmOthers(false)}
        onConfirm={() => void endOthers()}
        loading={endingOthers}
        title={`Sign out ${others} other ${others === 1 ? "device" : "devices"}?`}
        description="Every phone and computer except this one is signed out at once and must sign in again with the password. You stay signed in here."
        confirmLabel="Sign out others"
      />
    </SettingsSection>
  );
}

/**
 * Security: the sign-in email, the password (current, new of at least eight characters,
 * and its confirmation, with its own Change password), the devices signed in, and last, in
 * red, signing out on every device with a confirm that names the account.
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

      <DevicesSection onSignOutHere={() => void signOutHere()} busy={signingOut === "here"} />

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
  const [endOthers, setEndOthers] = useState(true);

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
    if (isDemoMode) {
      await supabase.auth.updateUser({ password: next });
    } else {
      // The server checks the current password (without making a new session), limits
      // attempts, and tells you by notification that it changed
      let answer: { error?: string; field?: "current" | "next" } = {};
      let ok = false;
      try {
        const response = await fetch("/api/auth/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ current, next }),
          credentials: "same-origin",
        });
        ok = response.ok;
        answer = await response.json().catch(() => ({}));
      } catch {
        answer = { error: "You seem to be offline. Try again." };
      }
      if (!ok) {
        setSaving(false);
        if (answer.field) setErrors({ [answer.field]: answer.error });
        else setSaveError(answer.error ?? "Couldn't change it. Try again.");
        return;
      }
      if (endOthers) await supabase.auth.signOut({ scope: "others" });
    }
    setSaving(false);
    setCurrent("");
    setNext("");
    setConfirm("");
    toast("Changed your password.", { description: endOthers && !isDemoMode ? "Every other device was signed out." : undefined });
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
    <SettingsSection title="Password" summary={`At least ${MIN_LENGTH} characters. You stay signed in on this device after changing it.`}>
      <form onSubmit={submit} noValidate>
        {/* Lets password managers pair the new password with the account */}
        <input type="text" name="username" autoComplete="username" value={email ?? ""} readOnly hidden />
        <div className="space-y-4">
          {field(currentId, "Current password", current, setCurrent, "current-password", errors.current)}
          {field(nextId, "New password", next, setNext, "new-password", errors.next, `At least ${MIN_LENGTH} characters.`)}
          {field(confirmId, "Confirm new password", confirm, setConfirm, "new-password", errors.confirm)}
          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-[var(--text)]">
            <input type="checkbox" checked={endOthers} onChange={(event) => setEndOthers(event.target.checked)} className="shrink-0" />
            <span>
              Sign out every other device
              <span className="block text-xs text-[var(--muted)]">Recommended if you think someone else knows your password.</span>
            </span>
          </label>
        </div>
        <SaveBar dirty={dirty} saving={saving} error={saveError} label="Change password" savingLabel="Changing" />
      </form>
    </SettingsSection>
  );
}
