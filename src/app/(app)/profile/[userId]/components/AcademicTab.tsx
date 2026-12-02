"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Missing } from "@/components/ui/Kit";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { identityLine, listOf, plural } from "./data";
import { ReadOnlyField, SaveBar, SettingsSection, SettingsStack, TagEditor } from "./parts";

const same = (a: string[], b: string[]) => a.length === b.length && a.every((item, i) => item === b[i]);

/**
 * Academic: the locked identity (roll number, programme, batch, role) as text, and the
 * interests and subjects the student edits, saved by the panel's one Save changes.
 */
export default function AcademicTab({ profile, onSaved }: { profile: Profile; onSaved: (next: Profile) => void }) {
  const storedInterests = profile.academic_interests ?? [];
  const storedSubjects = profile.preferred_subjects ?? [];
  const [interests, setInterests] = useState<string[]>(storedInterests);
  const [subjects, setSubjects] = useState<string[]>(storedSubjects);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const dirty = !same(interests, storedInterests) || !same(subjects, storedSubjects);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty || saving) return;
    setSaving(true);
    setSaveError(null);
    const updates = { academic_interests: interests, preferred_subjects: subjects };
    const { error } = await supabase.from("profiles").update(updates).eq("id", profile.id);
    setSaving(false);
    if (error) {
      setSaveError(`Couldn't save. ${error.message}`);
      return;
    }
    onSaved({ ...profile, ...updates });
    toast("Saved academic details.");
  };

  return (
    <SettingsStack>
      <SettingsSection title="Roll number and batch" summary={identityLine(profile) || undefined}>
        <dl className="grid gap-4 sm:grid-cols-2">
          <ReadOnlyField label="Roll number">{profile.roll_no ? <span className="tabular">{profile.roll_no}</span> : <Missing />}</ReadOnlyField>
          <ReadOnlyField label="Programme">{profile.programme || <Missing />}</ReadOnlyField>
          <ReadOnlyField label="Batch">{profile.batch_year ? <span className="tabular">{profile.batch_year}</span> : <Missing />}</ReadOnlyField>
          <ReadOnlyField label="Role">{profile.role === "admin" ? "Admin" : "Student"}</ReadOnlyField>
        </dl>
        <p className="mt-4 text-sm text-[var(--muted)]">
          {profile.role === "admin" ? "Change your batch under Personal. Roll numbers stay as registered." : "Ask an admin to change your roll number."}
        </p>
      </SettingsSection>

      <SettingsSection
        title="Interests and subjects"
        summary={`${storedInterests.length ? listOf(storedInterests) : "No interests yet"}; ${plural(storedSubjects.length, "subject")}.`}
      >
        <form onSubmit={save}>
          <div className="space-y-4">
            <TagEditor label="Research interests" values={interests} onChange={setInterests} placeholder="Organic synthesis" />
            <TagEditor label="Preferred subjects" values={subjects} onChange={setSubjects} placeholder="CY1010 Inorganic" />
          </div>
          <SaveBar dirty={dirty} saving={saving} error={saveError} />
        </form>
      </SettingsSection>
    </SettingsStack>
  );
}
