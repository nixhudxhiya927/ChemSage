import { useEffect, useState } from "react";
import { createClientComponentClient } from "@/lib/supabase";
import { ShieldCheck, Mail, Key, LogIn, AlertTriangle } from "lucide-react";
import type { Profile } from "@/lib/types";
import { formatTime } from "@/lib/utils";

export default function SecurityTab({ profile }: { profile: Profile }) {
  const supabase = createClientComponentClient();
  const [email, setEmail] = useState<string>("Loading...");
  const [lastLogin, setLastLogin] = useState<string>("Unknown");
  const [isVerified, setIsVerified] = useState<boolean>(false);

  useEffect(() => {
    const fetchAuthDetails = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setEmail(user.email || "Unknown");
        if (user.last_sign_in_at) {
          const date = new Date(user.last_sign_in_at);
          setLastLogin(`${date.toLocaleDateString()} at ${formatTime(user.last_sign_in_at)}`);
        }
        setIsVerified(!!user.email_confirmed_at);
      }
    };
    void fetchAuthDetails();
  }, []);

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[var(--fg-default)] mb-1">Security & Access</h2>
        <p className="text-sm text-[var(--fg-muted)]">Review your account's security status and active sessions.</p>
      </div>

      <div className="space-y-4">
        {/* Email & Verification */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-default)] text-[var(--fg-muted)]">
              <Mail size={20} />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)] mb-0.5">Email Address</p>
              <p className="text-sm font-bold text-[var(--fg-default)]">{email}</p>
            </div>
          </div>
          <div>
            {isVerified ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--success-muted)] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[var(--success)] border border-[var(--success-border)]">
                <ShieldCheck size={14} /> Verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--warning-muted)] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[var(--warning)] border border-[var(--warning-border)]">
                <AlertTriangle size={14} /> Unverified
              </span>
            )}
          </div>
        </div>

        {/* Password */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-default)] text-[var(--fg-muted)]">
              <Key size={20} />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)] mb-0.5">Password</p>
              <p className="text-sm font-bold text-[var(--fg-default)]">••••••••••••</p>
            </div>
          </div>
          <button className="text-xs font-bold text-[var(--accent-fg)] bg-[var(--accent)] hover:opacity-90 px-4 py-2 rounded-lg transition-colors">
            Reset Password
          </button>
        </div>

        {/* Last Login */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-default)] text-[var(--fg-muted)]">
              <LogIn size={20} />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)] mb-0.5">Last Login Session</p>
              <p className="text-sm font-bold text-[var(--fg-default)]">{lastLogin}</p>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
