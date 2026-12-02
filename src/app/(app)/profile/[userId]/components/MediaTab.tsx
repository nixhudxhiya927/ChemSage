"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/Input";
import { ConfirmDialog } from "@/components/ui/Modal";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { formatBytes } from "@/lib/utils";
import { Banner } from "./ProfileHeader";
import { SaveBar, SettingsSection, SettingsStack } from "./parts";

const MAX_BYTES = 10 * 1024 * 1024;

type Kind = "avatar" | "banner";

const SPEC: Record<Kind, { bucket: string; width: number; height: number; field: "avatar_url" | "banner_url"; noun: string; hint: string }> = {
  avatar: { bucket: "avatars", width: 512, height: 512, field: "avatar_url", noun: "profile photo", hint: "Square, at least 512 by 512. Cropped to a square and saved as WebP." },
  banner: { bucket: "banners", width: 1920, height: 600, field: "banner_url", noun: "banner", hint: "At least 1920 by 600. Cropped to fit and saved as WebP." },
};

/** Crops the image to the target ratio from its centre, scales it and encodes WebP at 0.85. */
function processImage(file: File, width: number, height: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Couldn't read the image."));
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => reject(new Error("This file isn't an image the browser can open."));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Couldn't process the image."));
          return;
        }
        const targetRatio = width / height;
        const imgRatio = img.width / img.height;
        let drawWidth = img.width;
        let drawHeight = img.height;
        let offsetX = 0;
        let offsetY = 0;
        if (imgRatio > targetRatio) {
          drawWidth = img.height * targetRatio;
          offsetX = (img.width - drawWidth) / 2;
        } else {
          drawHeight = img.width / targetRatio;
          offsetY = (img.height - drawHeight) / 2;
        }
        ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight, 0, 0, width, height);
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't compress the image."))), "image/webp", 0.85);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Media: the profile photo and the banner, each in its own panel. Choosing a file shows it
 * in place and makes that panel's Save changes primary; saving crops, compresses and uploads
 * it over the person's one file. Remove sits last as red words, with a confirm.
 */
export default function MediaTab({ profile, onSaved }: { profile: Profile; onSaved: (next: Profile) => void }) {
  return (
    <SettingsStack>
      <ImageSection
        kind="avatar"
        title="Profile photo"
        profile={profile}
        onSaved={onSaved}
        summary={profile.avatar_url ? "Your photo shows on your profile, in People and beside your uploads." : "No photo; your initials show instead."}
      />
      <ImageSection
        kind="banner"
        title="Banner"
        profile={profile}
        onSaved={onSaved}
        summary={profile.banner_url ? "Your image fills the band above your name." : "No banner; a plain grey band shows instead."}
      />
    </SettingsStack>
  );
}

function ImageSection({
  kind,
  title,
  summary,
  profile,
  onSaved,
}: {
  kind: Kind;
  title: string;
  summary: string;
  profile: Profile;
  onSaved: (next: Profile) => void;
}) {
  const spec = SPEC[kind];
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const current = profile[spec.field] ?? null;

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);

  // The chosen file's preview lives only until it is saved or discarded
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const shown = preview ?? current;
  const dirty = Boolean(file);

  const choose = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.files?.[0];
    e.target.value = "";
    if (!next) return;
    setSaveError(null);
    if (!next.type.startsWith("image/")) {
      setFieldError("Choose an image file: JPG, PNG or WebP.");
      return;
    }
    if (next.size > MAX_BYTES) {
      setFieldError(`This image is ${formatBytes(next.size)}. The limit is 10 MB.`);
      return;
    }
    setFieldError(null);
    setFile(next);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const blob = await processImage(file, spec.width, spec.height);
      const path = `${profile.id}.webp`;
      const { error: uploadError } = await supabase.storage.from(spec.bucket).upload(path, blob, {
        cacheControl: "3600",
        upsert: true,
        contentType: "image/webp",
      });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from(spec.bucket).getPublicUrl(path);
      // A fresh query string so the browser drops the old image
      const url = `${data.publicUrl}${data.publicUrl.includes("?") ? "&" : "?"}t=${Date.now()}`;
      const { error: updateError } = await supabase.from("profiles").update({ [spec.field]: url }).eq("id", profile.id);
      if (updateError) throw updateError;
      setFile(null);
      onSaved({ ...profile, [spec.field]: url });
      toast(`Saved your ${spec.noun}.`);
    } catch (err) {
      // A failed save keeps the chosen image so it can be tried again
      setSaveError(`Couldn't save. ${err instanceof Error ? err.message : "Try again."}`);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setRemoving(true);
    await supabase.storage.from(spec.bucket).remove([`${profile.id}.webp`]);
    const { error } = await supabase.from("profiles").update({ [spec.field]: null }).eq("id", profile.id);
    setRemoving(false);
    setConfirming(false);
    if (error) {
      toast.error(`Couldn't remove your ${spec.noun}.`);
      return;
    }
    onSaved({ ...profile, [spec.field]: undefined });
    toast(`Removed your ${spec.noun}.`);
  };

  return (
    <SettingsSection title={title} summary={summary}>
      <form onSubmit={save} noValidate>
        <div className={kind === "avatar" ? "flex flex-wrap items-center gap-4" : "space-y-4"}>
          {kind === "avatar" ? (
            <Avatar name={profile.name} src={shown} size={96} />
          ) : (
            <Banner src={shown} className="h-30 overflow-hidden rounded-[var(--radius-inner)] bg-[var(--ground)]" />
          )}
          <div className="min-w-0 flex-1">
            <p id={`${inputId}-label`} className="mb-2 text-sm font-medium text-[var(--text)]">
              {kind === "avatar" ? "Photo" : "Banner image"}
            </p>
            {/* The button is the control; the native input stays out of the tab order */}
            <input ref={inputRef} type="file" accept="image/*" tabIndex={-1} aria-hidden="true" className="sr-only" onChange={choose} />
            <div className="flex flex-wrap items-center gap-x-3">
              <Button
                variant="secondary"
                onClick={() => inputRef.current?.click()}
                disabled={saving}
                aria-describedby={`${inputId}-label ${inputId}-hint${fieldError ? ` ${inputId}-error` : ""}`}
              >
                {shown ? "Choose another" : "Choose image"}
              </Button>
              {file ? (
                <Button variant="text" onClick={() => setFile(null)} disabled={saving}>
                  Discard
                </Button>
              ) : null}
            </div>
            <p id={`${inputId}-hint`} className="mt-1 text-xs text-[var(--muted)]">
              {file ? `${file.name}, ${formatBytes(file.size)}. Not saved yet.` : spec.hint}
            </p>
            <FieldError id={`${inputId}-error`}>{fieldError}</FieldError>
          </div>
        </div>

        <SaveBar
          dirty={dirty}
          saving={saving}
          error={saveError}
          leading={
            current && !file ? (
              <Button variant="danger-ghost" onClick={() => setConfirming(true)}>
                Remove {spec.noun}
              </Button>
            ) : null
          }
        />
      </form>

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => void remove()}
        loading={removing}
        title={`Remove ${profile.name}'s ${spec.noun}?`}
        description={kind === "avatar" ? "Your initials show in its place until you add another." : "A plain grey band shows in its place until you add another."}
        confirmLabel="Remove"
      />
    </SettingsSection>
  );
}
