"use client";

import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Feedback";
import { Input, Label } from "@/components/ui/Input";
import { Panel } from "@/components/ui/Kit";
import { refreshQuota } from "@/lib/files";
import { isDemoMode, supabase } from "@/lib/supabase";
import type { AppLimits } from "@/lib/types";

type Field = { key: keyof AppLimits; label: string; unit: string; min: number; max: number; hint: string };

const GROUPS: Array<{ title: string; fields: Field[] }> = [
  {
    title: "Downloads, per person",
    fields: [
      { key: "downloads_per_day", label: "Files a day", unit: "files", min: 1, max: 10000, hint: "Counted over the last 24 hours" },
      { key: "download_mb_per_day", label: "Size a day", unit: "MB", min: 10, max: 100000, hint: "Protects the monthly data allowance" },
      { key: "downloads_per_10min", label: "Files in 10 minutes", unit: "files", min: 1, max: 1000, hint: "Stops scripts that grab everything" },
    ],
  },
  {
    title: "Previews, per person",
    fields: [
      { key: "views_per_day", label: "Previews a day", unit: "files", min: 1, max: 10000, hint: "Reopening a file within 30 minutes counts once" },
      { key: "views_per_10min", label: "Previews in 10 minutes", unit: "files", min: 1, max: 1000, hint: "" },
    ],
  },
  {
    title: "Uploads, per person",
    fields: [
      { key: "uploads_per_day", label: "Uploads a day", unit: "files", min: 1, max: 1000, hint: "" },
      { key: "upload_mb_per_day", label: "Upload size a day", unit: "MB", min: 10, max: 10000, hint: "" },
    ],
  },
];

/** The per-file size limits, set with sliders. Storage enforces them on every upload. */
const SIZE_FIELDS: Array<{ key: "max_file_mb" | "large_file_mb"; label: string; hint: string }> = [
  { key: "max_file_mb", label: "Largest file anyone can upload", hint: "Bigger files can be compressed in the upload form, or sent to you for approval." },
  { key: "large_file_mb", label: "Largest file you can approve", hint: "The most you can allow one file when approving a request." },
];
const SIZE_MAX = 500;
const SIZE_PRESETS = [10, 25, 50, 100, 200];

const DEMO_LIMITS: AppLimits = {
  downloads_per_day: 60,
  download_mb_per_day: 750,
  downloads_per_10min: 20,
  views_per_day: 250,
  views_per_10min: 50,
  uploads_per_day: 25,
  upload_mb_per_day: 400,
  max_file_mb: 50,
  large_file_mb: 50,
};

/** The fair-use limits, which admins can loosen or tighten. Admins themselves are never limited. */
export function LimitsPanel({ className }: { className?: string }) {
  const ids = useId();
  const [saved, setSaved] = useState<AppLimits | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    const apply = (limits: AppLimits) => {
      setSaved(limits);
      setDraft(Object.fromEntries(Object.entries(limits).map(([key, value]) => [key, String(value)])));
    };
    if (isDemoMode) {
      void Promise.resolve().then(() => alive && apply(DEMO_LIMITS));
    } else {
      void supabase
        .from("app_limits")
        .select("*")
        .maybeSingle()
        .then(({ data, error: loadError }) => {
          if (!alive) return;
          if (loadError || !data) setError(loadError && !/app_limits/.test(loadError.message) ? loadError.message : "Limits arrive with the next database update.");
          else apply(data as AppLimits);
        });
    }
    return () => {
      alive = false;
    };
  }, []);

  const fields: Array<{ key: keyof AppLimits; min: number; max: number }> = [
    ...GROUPS.flatMap((group) => group.fields),
    ...SIZE_FIELDS.map((field) => ({ key: field.key, min: 1, max: SIZE_MAX })),
  ];
  const maxFile = Number(draft.max_file_mb);
  const largeFile = Number(draft.large_file_mb);
  const invalid = fields.find((field) => {
    const value = Number(draft[field.key]);
    return !Number.isInteger(value) || value < field.min || value > field.max;
  });
  const dirty = saved ? fields.some((field) => String(saved[field.key]) !== draft[field.key]) : false;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!saved || invalid || !dirty) return;
    const patch = Object.fromEntries(fields.map((field) => [field.key, Number(draft[field.key])])) as Partial<AppLimits>;
    if ((patch.large_file_mb ?? 0) < (patch.max_file_mb ?? 0)) patch.large_file_mb = patch.max_file_mb;
    setSaving(true);
    const { error: saveError } = isDemoMode ? { error: null } : await supabase.from("app_limits").update(patch).eq("id", true);
    setSaving(false);
    if (saveError) return toast.error(`Couldn't save the limits. ${saveError.message}`);
    const next = { ...saved, ...patch };
    setSaved(next);
    setDraft(Object.fromEntries(Object.entries(next).map(([key, value]) => [key, String(value)])));
    void refreshQuota();
    toast.success("Limits saved. They apply at once.");
  };

  return (
    <Panel title="Fair-use limits" titleId="admin-limits" className={className}>
      {error ? (
        <p className="text-sm text-[var(--muted)]">{error}</p>
      ) : !saved ? (
        <div aria-hidden="true" className="space-y-3">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : (
        <form onSubmit={save} noValidate>
          <p className="mb-4 text-sm text-[var(--muted)]">
            Generous enough for exam season, tight enough that one person or script can&apos;t use up the free plan for everyone. Members see what&apos;s left, get a warning at 80% and a notification when a limit is reached.
          </p>
          <div className="grid gap-6 @min-[760px]:grid-cols-3">
            {GROUPS.map((group) => (
              <fieldset key={group.title} className="space-y-3">
                <legend className="mb-1 text-sm font-medium text-[var(--text)]">{group.title}</legend>
                {group.fields.map((field) => {
                  const value = Number(draft[field.key]);
                  const bad = !Number.isInteger(value) || value < field.min || value > field.max;
                  return (
                    <div key={field.key}>
                      <Label htmlFor={`${ids}-${field.key}`} className="text-[13px]">
                        {field.label}
                      </Label>
                      <div className="flex items-center gap-2">
                        <Input
                          id={`${ids}-${field.key}`}
                          type="number"
                          inputMode="numeric"
                          min={field.min}
                          max={field.max}
                          value={draft[field.key] ?? ""}
                          error={bad}
                          onChange={(event) => setDraft((current) => ({ ...current, [field.key]: event.target.value }))}
                          className="tabular"
                        />
                        <span className="w-10 shrink-0 text-xs text-[var(--muted)]">{field.unit}</span>
                      </div>
                      <p className={bad ? "mt-1 text-xs text-[var(--negative)]" : "mt-1 text-xs text-[var(--muted)]"}>
                        {bad ? `Between ${field.min} and ${field.max}.` : field.hint}
                      </p>
                    </div>
                  );
                })}
              </fieldset>
            ))}
          </div>
          <fieldset className="mt-6 border-t border-[var(--rule)] pt-5">
            <legend className="sr-only">File size</legend>
            <p className="text-sm font-medium text-[var(--text)]">File size, per upload</p>
            <div className="mt-3 grid gap-5 @min-[760px]:grid-cols-2">
              {SIZE_FIELDS.map((field) => {
                const value = Number(draft[field.key]);
                const bad = !Number.isInteger(value) || value < 1 || value > SIZE_MAX;
                const set = (next: number) => setDraft((current) => ({ ...current, [field.key]: String(Math.min(SIZE_MAX, Math.max(1, Math.round(next)))) }));
                return (
                  <div key={field.key}>
                    <div className="flex items-center justify-between gap-3">
                      <Label htmlFor={`${ids}-${field.key}`} className="mb-0 text-[13px]">
                        {field.label}
                      </Label>
                      <div className="flex items-center gap-1.5">
                        <Input
                          id={`${ids}-${field.key}`}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={SIZE_MAX}
                          value={draft[field.key] ?? ""}
                          error={bad}
                          onChange={(event) => setDraft((current) => ({ ...current, [field.key]: event.target.value }))}
                          className="w-20 tabular"
                        />
                        <span className="text-xs text-[var(--muted)]">MB</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={SIZE_MAX}
                      step={1}
                      value={bad ? 1 : value}
                      onChange={(event) => set(Number(event.target.value))}
                      aria-label={`${field.label}, in MB`}
                      className="mt-3 w-full accent-[var(--accent)]"
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {SIZE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => set(preset)}
                          aria-pressed={value === preset}
                          className={
                            value === preset
                              ? "h-7 rounded-[var(--radius-control)] bg-[var(--active)] px-2.5 text-xs font-medium text-[var(--active-ink)]"
                              : "h-7 rounded-[var(--radius-control)] px-2.5 text-xs text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)] hover:bg-[var(--hover)]"
                          }
                        >
                          {preset} MB
                        </button>
                      ))}
                    </div>
                    <p className={bad ? "mt-2 text-xs text-[var(--negative)]" : "mt-2 text-xs text-[var(--muted)]"}>{bad ? `Between 1 and ${SIZE_MAX} MB.` : field.hint}</p>
                  </div>
                );
              })}
            </div>
            {largeFile < maxFile ? <p className="mt-3 text-xs text-[var(--warning)]">The approval limit will be raised to {maxFile} MB to match the normal limit.</p> : null}
            {Math.max(maxFile, largeFile) > 50 ? (
              <p className="mt-3 text-xs text-[var(--muted)]">
                Over 50 MB also needs the project-wide upload limit raised in Supabase (Storage settings); the free plan stops at 50 MB.
              </p>
            ) : null}
          </fieldset>
          <div className="mt-5 flex items-center justify-end gap-3">
            {dirty ? <span className="text-xs text-[var(--muted)]">Unsaved changes</span> : null}
            <Button type="submit" loading={saving} disabled={!dirty || Boolean(invalid)}>
              Save limits
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}
