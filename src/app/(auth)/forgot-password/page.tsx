"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { AuthHeading, DemoNotice, Field, PasswordField } from "@/components/auth/AuthFields";
import { Button, ButtonLink } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/Feedback";
import { fieldClasses } from "@/components/ui/Input";
import { createClientComponentClient, isDemoMode } from "@/lib/supabase";
import { isSmailEmail, normalizeEmail } from "@/lib/rollno";

const supabase = createClientComponentClient();
const CODE_LENGTH = 6;

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState<string[]>(Array(CODE_LENGTH).fill(""));
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [timer, setTimer] = useState(60);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (step !== 2 || timer <= 0) return;
    const interval = setInterval(() => setTimer((value) => value - 1), 1000);
    return () => clearInterval(interval);
  }, [step, timer]);

  useEffect(() => {
    if (step === 2) inputsRef.current[0]?.focus();
  }, [step]);

  const otpValue = useMemo(() => otp.join(""), [otp]);

  const sendOtp = async () => {
    const normalizedEmail = normalizeEmail(email);
    if (!isSmailEmail(normalizedEmail)) {
      throw new Error("Enter your IITM smail address or a valid roll number.");
    }
    const { error: otpError } = await supabase.auth.resetPasswordForEmail(normalizedEmail);
    if (otpError) throw otpError;
  };

  /** Runs a step's async work with shared loading and error handling. */
  const run = async (work: () => Promise<void>, fallback: string) => {
    setLoading(true);
    setError(null);
    try {
      await work();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : fallback);
    } finally {
      setLoading(false);
    }
  };

  /** Fills the code boxes from `index`, so pasting the whole code works. */
  const writeDigits = (index: number, raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, CODE_LENGTH - index).split("");
    if (!digits.length) {
      setOtp((current) => current.map((item, i) => (i === index ? "" : item)));
      return;
    }
    setOtp((current) => current.map((item, i) => (i >= index && i < index + digits.length ? digits[i - index] : item)));
    inputsRef.current[Math.min(index + digits.length, CODE_LENGTH - 1)]?.focus();
  };

  const back = () => {
    setError(null);
    if (step === 1) window.history.back();
    else setStep((value) => (value - 1) as 1 | 2 | 3);
  };

  if (step === 4) {
    return (
      <div className="animate-scale-in text-center">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--success-border)] bg-[var(--success-muted)] text-[var(--success)]">
          <CheckCircle2 size={22} />
        </div>
        <h1 className="font-display text-[1.75rem] font-bold leading-tight">Password updated</h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--fg-muted)]">Your new password is set. Sign in with it to get back to the workspace.</p>
        <ButtonLink href="/login" size="lg" block className="mt-7">
          Go to sign in
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex items-center justify-between">
        <button
          type="button"
          onClick={back}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fg-muted)] transition-colors hover:text-[var(--fg-default)]"
        >
          <ArrowLeft size={14} /> Back
        </button>
        <span className="text-overline text-[0.625rem] text-[var(--fg-faint)]" aria-label={`Step ${step} of 3`}>
          Step {step} of 3
        </span>
      </div>

      {/* Progress through the three steps */}
      <div aria-hidden="true" className="mb-7 grid grid-cols-3 gap-1.5">
        {[1, 2, 3].map((n) => (
          <span key={n} className={`h-1 rounded-full transition-colors ${n <= step ? "bg-[var(--accent)]" : "bg-[var(--tint-3)]"}`} />
        ))}
      </div>

      {isDemoMode ? <DemoNotice>Demo mode: no email is sent, and any 6-digit code is accepted.</DemoNotice> : null}

      {step === 1 ? (
        <form
          className="animate-slide-up space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await sendOtp();
              setOtp(Array(CODE_LENGTH).fill(""));
              setStep(2);
              setTimer(60);
            }, "Unable to send the code.");
          }}
        >
          <AuthHeading title="Reset your password" description="Enter your roll number and we'll email a 6-digit code to your smail address." />
          <Field
            label="IITM email or roll number"
            type="text"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="CY25B013"
            required
            autoFocus
          />
          <InlineAlert message={error} />
          <Button type="submit" size="lg" block loading={loading}>
            {loading ? "Sending…" : "Send code"}
          </Button>
        </form>
      ) : null}

      {step === 2 ? (
        <form
          className="animate-slide-up space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              if (otpValue.length !== CODE_LENGTH) throw new Error("Enter all 6 digits of the code.");
              const { error: verifyError } = await supabase.auth.verifyOtp({ email: normalizeEmail(email), token: otpValue, type: "recovery" });
              if (verifyError) throw verifyError;
              setStep(3);
            }, "Unable to verify the code.");
          }}
        >
          <AuthHeading
            title="Check your inbox"
            description={
              <>
                We sent a 6-digit code to <span className="text-mono font-medium text-[var(--fg-default)]">{normalizeEmail(email)}</span>.
              </>
            }
          />

          <fieldset>
            <legend className="mb-1.5 text-xs font-semibold text-[var(--fg-muted)]">Verification code</legend>
            <div className="flex justify-between gap-2">
              {otp.map((digit, index) => (
                <input
                  key={index}
                  ref={(node) => {
                    inputsRef.current[index] = node;
                  }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={index === 0 ? "one-time-code" : "off"}
                  aria-label={`Digit ${index + 1}`}
                  maxLength={CODE_LENGTH}
                  value={digit}
                  onChange={(e) => writeDigits(index, e.target.value)}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => {
                    if (e.key === "Backspace" && !otp[index]) inputsRef.current[index - 1]?.focus();
                    if (e.key === "ArrowLeft") inputsRef.current[index - 1]?.focus();
                    if (e.key === "ArrowRight") inputsRef.current[index + 1]?.focus();
                  }}
                  className={fieldClasses(false, "text-mono h-14 w-full min-w-0 px-0 text-center text-xl font-semibold")}
                />
              ))}
            </div>
          </fieldset>

          <InlineAlert message={error} />

          <Button type="submit" size="lg" block loading={loading} disabled={otpValue.length !== CODE_LENGTH}>
            {loading ? "Verifying…" : "Verify code"}
          </Button>

          <p className="text-center text-[0.8125rem] text-[var(--fg-muted)]">
            {timer > 0 ? (
              <>
                Didn&apos;t get it? You can resend in <span className="text-mono tabular">0:{timer.toString().padStart(2, "0")}</span>
              </>
            ) : (
              <button
                type="button"
                className="font-semibold text-[var(--accent)] hover:underline"
                onClick={() =>
                  void run(async () => {
                    await sendOtp();
                    setTimer(60);
                  }, "Unable to resend the code.")
                }
              >
                Resend the code
              </button>
            )}
          </p>
        </form>
      ) : null}

      {step === 3 ? (
        <form
          className="animate-slide-up space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              if (password.length < 6) throw new Error("Password must be at least 6 characters.");
              if (password !== confirmPassword) throw new Error("The two passwords don't match.");
              const { error: updateError } = await supabase.auth.updateUser({ password });
              if (updateError) throw updateError;
              setStep(4);
            }, "Unable to update the password.");
          }}
        >
          <AuthHeading title="Choose a new password" description="Pick something you don't use anywhere else." />
          <PasswordField label="New password" name="new-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} hint="At least 6 characters." autoFocus />
          <PasswordField label="Confirm new password" name="confirm-password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={6} />
          <InlineAlert message={error} />
          <Button type="submit" size="lg" block loading={loading}>
            {loading ? "Updating…" : "Update password"}
          </Button>
        </form>
      ) : null}

      <p className="mt-6 text-center text-[0.8125rem] text-[var(--fg-muted)]">
        Remembered it?{" "}
        <Link href="/login" className="font-semibold text-[var(--accent)] hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
