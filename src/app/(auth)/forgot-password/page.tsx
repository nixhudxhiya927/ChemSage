"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AuthHeading, AuthLine, AuthLinks, AuthStep, DemoLine, Field, FormError, PasswordField } from "@/components/auth/AuthFields";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FieldError, fieldClasses } from "@/components/ui/Input";
import { createClientComponentClient, isDemoMode } from "@/lib/supabase";
import { isSmailEmail, normalizeEmail } from "@/lib/rollno";

const supabase = createClientComponentClient();
const CODE_LENGTH = 6;
const MIN_PASSWORD = 6;
const RESEND_AFTER = 60;

type Step = "email" | "code" | "done";
type Errors = Partial<Record<"email" | "code" | "password" | "confirm" | "form", string>>;

const emptyCode = () => Array<string>(CODE_LENGTH).fill("");
const countdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState<string[]>(emptyCode);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  // A recovery code works once: after it verifies, a retry only sets the password
  const [verified, setVerified] = useState(false);
  const [timer, setTimer] = useState(RESEND_AFTER);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const doneRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (step !== "code" || timer <= 0) return;
    const interval = setInterval(() => setTimer((value) => value - 1), 1000);
    return () => clearInterval(interval);
  }, [step, timer]);

  // Step 2 replaces step 1 in place; focus moves to the code field
  useEffect(() => {
    if (step === "code") inputsRef.current[0]?.focus();
    if (step === "done") doneRef.current?.focus();
  }, [step]);

  const otpValue = useMemo(() => otp.join(""), [otp]);
  const address = normalizeEmail(email);

  const sendCode = async () => {
    const { error: otpError } = await supabase.auth.resetPasswordForEmail(address);
    if (otpError) throw otpError;
  };

  /** Fills the code boxes from `index`, so pasting the whole code works. */
  const writeDigits = (index: number, raw: string) => {
    if (errors.code) setErrors((current) => ({ ...current, code: undefined }));
    const digits = raw.replace(/\D/g, "").slice(0, CODE_LENGTH - index).split("");
    if (!digits.length) {
      setOtp((current) => current.map((item, i) => (i === index ? "" : item)));
      return;
    }
    setOtp((current) => current.map((item, i) => (i >= index && i < index + digits.length ? digits[i - index] : item)));
    inputsRef.current[Math.min(index + digits.length, CODE_LENGTH - 1)]?.focus();
  };

  const submitEmail = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isSmailEmail(address)) {
      setErrors({ email: "Enter your IITM smail address or a valid roll number." });
      event.currentTarget.querySelector<HTMLInputElement>('[name="username"]')?.focus();
      return;
    }
    setLoading(true);
    setErrors({});
    try {
      await sendCode();
      setOtp(emptyCode());
      setVerified(false);
      setPassword("");
      setConfirmPassword("");
      setTimer(RESEND_AFTER);
      setStep("code");
    } catch (caught) {
      setErrors({ form: caught instanceof Error ? caught.message : "Couldn't send the code. Try again." });
    } finally {
      setLoading(false);
    }
  };

  const submitCode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found: Errors = {};
    if (!verified && otpValue.length !== CODE_LENGTH) found.code = "Enter all 6 digits of the code.";
    if (password.length < MIN_PASSWORD) found.password = `Use at least ${MIN_PASSWORD} characters.`;
    else if (password !== confirmPassword) found.confirm = "Passwords don't match.";
    if (Object.keys(found).length) {
      setErrors(found);
      // Focus the first field with red words under it
      if (found.code) inputsRef.current[Math.max(0, otp.findIndex((digit) => !digit))]?.focus();
      else event.currentTarget.querySelector<HTMLInputElement>(`[name="${found.password ? "new-password" : "confirm-password"}"]`)?.focus();
      return;
    }

    setLoading(true);
    setErrors({});
    try {
      if (!verified) {
        const { error: verifyError } = await supabase.auth.verifyOtp({ email: address, token: otpValue, type: "recovery" });
        if (verifyError) {
          setErrors({ code: "That code is wrong or has expired." });
          inputsRef.current[0]?.focus();
          return;
        }
        setVerified(true);
      }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setStep("done");
    } catch (caught) {
      setErrors({ form: caught instanceof Error ? caught.message : "Couldn't set the password. Try again." });
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setResending(true);
    setErrors({});
    try {
      await sendCode();
      setOtp(emptyCode());
      setVerified(false);
      setTimer(RESEND_AFTER);
      inputsRef.current[0]?.focus();
    } catch (caught) {
      setErrors({ form: caught instanceof Error ? caught.message : "Couldn't resend the code. Try again." });
    } finally {
      setResending(false);
    }
  };

  if (step === "done") {
    return (
      <>
        <AuthHeading ref={doneRef} title="Password updated">
          <AuthLine>Sign in with your new password.</AuthLine>
        </AuthHeading>
        <ButtonLink href="/login" variant="primary" block>
          Sign in
        </ButtonLink>
      </>
    );
  }

  if (step === "email") {
    return (
      <>
        <AuthHeading title="Reset password">
          <AuthStep step={1} of={2} />
          <AuthLine>We email a 6-digit code to your smail address.</AuthLine>
        </AuthHeading>

        <form className="space-y-4" onSubmit={submitEmail} noValidate>
          <Field
            label="IITM email or roll number"
            type="text"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errors.email) setErrors({});
            }}
            placeholder="CY25B013"
            error={errors.email}
            required
            autoFocus
          />
          <FormError>{errors.form}</FormError>
          <Button type="submit" variant="primary" block loading={loading}>
            {loading ? "Sending" : "Send code"}
          </Button>
        </form>

        <AuthLinks>
          <Link href="/login" className="text-link text-sm">
            Back to sign in
          </Link>
        </AuthLinks>

        {isDemoMode ? <DemoLine>Demo mode: no email is sent, and any 6-digit code works.</DemoLine> : null}
      </>
    );
  }

  return (
    <>
      <AuthHeading title="Reset password">
        <AuthStep step={2} of={2} />
        <AuthLine>
          We sent a 6-digit code to <span className="break-all text-[var(--text)]">{address}</span>.
        </AuthLine>
      </AuthHeading>

      <form className="space-y-4" onSubmit={submitCode} noValidate>
        <fieldset aria-describedby={errors.code ? "reset-code-error" : undefined} disabled={verified}>
          <legend className="mb-2 text-sm font-medium text-[var(--text)]">Code from your email</legend>
          <div className="flex gap-2">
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
                aria-invalid={errors.code ? true : undefined}
                maxLength={CODE_LENGTH}
                value={digit}
                onChange={(e) => writeDigits(index, e.target.value)}
                onFocus={(e) => e.target.select()}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !otp[index]) inputsRef.current[index - 1]?.focus();
                  if (e.key === "ArrowLeft") inputsRef.current[index - 1]?.focus();
                  if (e.key === "ArrowRight") inputsRef.current[index + 1]?.focus();
                }}
                className={fieldClasses(Boolean(errors.code), "h-14 min-w-0 flex-1 px-0 text-center text-2xl tabular")}
              />
            ))}
          </div>
          <FieldError id="reset-code-error">{errors.code}</FieldError>
        </fieldset>

        <PasswordField
          label="New password"
          name="new-password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (errors.password || errors.confirm) setErrors((current) => ({ ...current, password: undefined, confirm: undefined }));
          }}
          error={errors.password}
          hint={`At least ${MIN_PASSWORD} characters.`}
          required
          minLength={MIN_PASSWORD}
        />
        <PasswordField
          label="Confirm new password"
          name="confirm-password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            if (errors.confirm) setErrors((current) => ({ ...current, confirm: undefined }));
          }}
          error={errors.confirm}
          required
          minLength={MIN_PASSWORD}
        />

        <FormError>{errors.form}</FormError>

        <Button type="submit" variant="primary" block loading={loading}>
          {loading ? "Setting password" : "Set password"}
        </Button>
      </form>

      <AuthLinks>
        <Button variant="text" disabled={timer > 0 || resending || verified} onClick={() => void resend()}>
          {resending ? (
            "Sending"
          ) : timer > 0 ? (
            <span>
              Resend code in <span className="tabular">{countdown(timer)}</span>
            </span>
          ) : (
            "Resend code"
          )}
        </Button>
        <Button
          variant="text"
          disabled={verified}
          onClick={() => {
            setErrors({});
            setStep("email");
          }}
        >
          Change email
        </Button>
        <Link href="/login" className="text-link text-sm">
          Back to sign in
        </Link>
      </AuthLinks>

      {isDemoMode ? <DemoLine>Demo mode: no email is sent, and any 6-digit code works.</DemoLine> : null}
    </>
  );
}
