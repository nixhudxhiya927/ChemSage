"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { FieldError, Input, Label, Textarea } from "@/components/ui/Input";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { SaveBar, SettingsSection, SettingsStack } from "./parts";

const BIO_MAX = 255;

/**
 * Personal: the name classmates see and a short bio, saved together by one Save changes.
 * Admins also edit their batch here; for everyone else the database keeps the batch fixed,
 * so it shows as locked text under Academic.
 */
export default function PersonalTab({ profile, onSaved }: { profile: Profile; onSaved: (next: Profile) => void }) {
  const nameId = useId();
  const bioId = useId();
  const batchId = useId();
  const isAdmin = profile.role === "admin";
  const storedBatch = profile.batch_year ? String(profile.batch_year) : "";
  const [name, setName] = useState(profile.name ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [batch, setBatch] = useState(storedBatch);
  const [nameError, setNameError] = useState<string | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const batchChanged = isAdmin && batch.trim() !== storedBatch;
  const dirty = name.trim() !== (profile.name ?? "").trim() || bio.trim() !== (profile.bio ?? "").trim() || batchChanged;
  const storedBio = profile.bio?.trim();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty || saving) return;
    const nextName = name.trim().replace(/\s+/g, " ");
    const year = Number(batch.trim());
    const nameProblem = nextName ? null : "Enter your name.";
    const batchProblem = batchChanged && (!/^\d{4}$/.test(batch.trim()) || year < 2000 || year > 2100) ? "Enter a year such as 2025." : null;
    setNameError(nameProblem);
    setBatchError(batchProblem);
    if (nameProblem || batchProblem) return;
    setSaveError(null);
    setSaving(true);
    const updates: Partial<Profile> & { name: string; bio: string } = { name: nextName, bio: bio.trim() };
    if (batchChanged) updates.batch_year = year;
    const { error } = await supabase.from("profiles").update(updates).eq("id", profile.id);
    setSaving(false);
    if (error) {
      // A failed save keeps what was typed
      setSaveError(`Couldn't save. ${error.message}`);
      return;
    }
    setName(updates.name);
    setBio(updates.bio);
    onSaved({ ...profile, ...updates });
    toast("Saved personal details.");
  };

  return (
    <SettingsStack>
      <SettingsSection
        title={isAdmin ? "Name, batch and bio" : "Name and bio"}
        summary={`${profile.name}; ${storedBio ? `a bio of ${storedBio.length} characters` : "no bio yet"}.`}
      >
        <form onSubmit={save} noValidate>
          <div className="space-y-4">
            <div>
              <Label htmlFor={nameId}>Full name</Label>
              <Input
                id={nameId}
                value={name}
                maxLength={80}
                autoComplete="name"
                error={Boolean(nameError)}
                aria-describedby={nameError ? `${nameId}-error` : undefined}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(null);
                }}
              />
              <FieldError id={`${nameId}-error`}>{nameError}</FieldError>
            </div>
            {isAdmin ? (
              <div>
                <Label htmlFor={batchId}>Batch</Label>
                <Input
                  id={batchId}
                  value={batch}
                  inputMode="numeric"
                  maxLength={4}
                  className="tabular max-w-32"
                  error={Boolean(batchError)}
                  aria-describedby={batchError ? `${batchId}-error` : undefined}
                  onChange={(e) => {
                    setBatch(e.target.value);
                    if (batchError) setBatchError(null);
                  }}
                />
                <FieldError id={`${batchId}-error`}>{batchError}</FieldError>
              </div>
            ) : null}
            <div>
              <Label htmlFor={bioId}>Bio</Label>
              <Textarea
                id={bioId}
                value={bio}
                rows={4}
                maxLength={BIO_MAX}
                placeholder="A line or two: your year, your labs, what you study."
                aria-describedby={`${bioId}-count`}
                onChange={(e) => setBio(e.target.value)}
              />
              <p id={`${bioId}-count`} className="tabular mt-2 text-right text-xs text-[var(--muted)]">
                {bio.length} of {BIO_MAX}
              </p>
            </div>
          </div>
          <SaveBar dirty={dirty} saving={saving} error={saveError} />
        </form>
      </SettingsSection>
    </SettingsStack>
  );
}
