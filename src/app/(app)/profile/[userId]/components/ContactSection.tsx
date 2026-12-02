"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FieldError, Input, Label } from "@/components/ui/Input";
import { supabase } from "@/lib/supabase";
import type { Profile, ProfileContact } from "@/lib/types";
import { formatPhone } from "@/app/(app)/people/_parts/contact";
import { SaveBar, SettingsSection } from "./parts";

const PHONE_PATTERN = /^\+?[0-9 ()-]{7,20}$/;

/**
 * Contact: the institute email (read only) and an optional phone number with one switch for
 * whether the department can see it. Saved to profile_contacts; row-level security shows the
 * number to other members only while the switch is on. Mounted once the row has loaded.
 */
export default function ContactSection({
  profile,
  contact,
  onSaved,
}: {
  profile: Profile;
  contact: ProfileContact | null;
  onSaved: (next: ProfileContact | null) => void;
}) {
  const phoneId = useId();
  const visibleId = useId();
  const storedPhone = contact?.phone ?? "";
  const storedVisible = contact?.phone_visible ?? true;
  const [phone, setPhone] = useState(storedPhone);
  const [visible, setVisible] = useState(storedVisible);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty = phone.trim() !== storedPhone.trim() || visible !== storedVisible;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!dirty || saving) return;
    const next = phone.trim();
    if (next && !PHONE_PATTERN.test(next)) {
      setPhoneError("Enter a phone number with digits only, such as +91 98400 12345.");
      return;
    }
    setPhoneError(null);
    setSaveError(null);
    setSaving(true);
    const row = { user_id: profile.id, phone: next || null, phone_visible: visible };
    const { data, error } = await supabase.from("profile_contacts").upsert(row, { onConflict: "user_id" }).select("user_id, phone, phone_visible, updated_at").maybeSingle();
    setSaving(false);
    if (error) {
      setSaveError(`Couldn't save. ${error.message}`);
      return;
    }
    onSaved((data as ProfileContact | null) ?? row);
    toast(next ? (visible ? "Saved. Your number is visible to the department." : "Saved. Only you can see your number.") : "Removed your phone number.");
  };

  const summary = storedPhone
    ? `${formatPhone(storedPhone)}, ${storedVisible ? "visible to the department" : "visible only to you"}.`
    : "No phone number. Classmates can still email you.";

  return (
    <SettingsSection title="Contact" summary={summary}>
      <form onSubmit={save} noValidate>
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium text-[var(--text)]">Institute email</p>
            <p className="break-all text-sm text-[var(--muted)]">{profile.email || "Not recorded yet; it appears after your next sign-in."}</p>
          </div>
          <div>
            <Label htmlFor={phoneId}>Phone number</Label>
            <div className="flex gap-2">
              <Input
                id={phoneId}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phone}
                maxLength={20}
                placeholder="+91 98400 12345"
                className="tabular"
                error={Boolean(phoneError)}
                aria-describedby={phoneError ? `${phoneId}-error` : `${phoneId}-hint`}
                onChange={(event) => {
                  setPhone(event.target.value);
                  if (phoneError) setPhoneError(null);
                }}
              />
              {phone ? (
                <Button variant="ghost" onClick={() => setPhone("")}>
                  Clear
                </Button>
              ) : null}
            </div>
            {!phoneError ? (
              <p id={`${phoneId}-hint`} className="mt-2 text-xs text-[var(--muted)]">
                Used for Call and WhatsApp buttons on your profile and in People.
              </p>
            ) : null}
            <FieldError id={`${phoneId}-error`}>{phoneError}</FieldError>
          </div>
          <label htmlFor={visibleId} className="flex items-start gap-3 rounded-[var(--radius-inner)] bg-[var(--raised)] p-3 shadow-[inset_0_0_0_1px_var(--border)]">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-[var(--text)]">Show my number to the department</span>
              <span className="block text-xs text-[var(--muted)]">Only signed-in members of ChemSAGE can see it. Turn it off any time.</span>
            </span>
            <input id={visibleId} type="checkbox" className="switch mt-1" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
          </label>
        </div>
        <SaveBar dirty={dirty} saving={saving} error={saveError} />
      </form>
    </SettingsSection>
  );
}
