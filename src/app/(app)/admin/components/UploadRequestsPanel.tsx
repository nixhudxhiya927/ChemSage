"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { Input, Textarea } from "@/components/ui/Input";
import { isDemoMode, supabase } from "@/lib/supabase";
import type { UploadRequest } from "@/lib/types";
import { formatBytes, timeAgo } from "@/lib/utils";
import { plural } from "./adminData";
import { BlockHead } from "./shared";

const MB = 1024 * 1024;

/** What an admin is offered by default: the file plus a little room, within the large-file limit. */
function suggestedMb(size: number, ceiling: number) {
  return Math.min(ceiling, Math.max(Math.ceil(size / MB), Math.ceil((size * 1.1) / MB) + 1));
}

/**
 * Members asking to upload one file over the normal size limit. The admin chooses how big this
 * one file may be (at least the file, at most the large-file limit); approving allows one upload
 * of up to that size within 7 days. Either way the member is notified.
 */
export function UploadRequestsPanel() {
  const [rows, setRows] = useState<UploadRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [sizes, setSizes] = useState<Record<string, string>>({});
  const [ceiling, setCeiling] = useState(50);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    if (isDemoMode) {
      void Promise.resolve().then(() => alive && setRows([]));
      return () => {
        alive = false;
      };
    }
    void supabase
      .from("app_limits")
      .select("large_file_mb")
      .maybeSingle()
      .then(({ data }) => {
        if (alive && data?.large_file_mb) setCeiling(data.large_file_mb as number);
      });
    void supabase
      .from("upload_requests")
      .select("*, requester:profiles!user_id(id, name, roll_no)")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(100)
      .then(({ data, error: loadError }) => {
        if (!alive) return;
        if (loadError) setError(/upload_requests/.test(loadError.message) ? "Requests arrive with the next database update." : loadError.message);
        else setRows((data ?? []) as unknown as UploadRequest[]);
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const decide = useCallback(async (request: UploadRequest, status: "approved" | "rejected") => {
    const floor = Math.ceil(request.file_size / MB);
    const chosen = Number(sizes[request.id] ?? suggestedMb(request.file_size, ceiling));
    if (status === "approved" && (!Number.isInteger(chosen) || chosen < floor || chosen > ceiling)) {
      return toast.error(`Choose a size between ${floor} and ${ceiling} MB.`);
    }
    setBusy(request.id);
    const note = notes[request.id]?.trim() || null;
    const patch = status === "approved" ? { status, decision_note: note, approved_mb: chosen } : { status, decision_note: note };
    let { error: decideError } = await supabase.from("upload_requests").update(patch).eq("id", request.id);
    // A database without the approved size column still takes the decision
    if (decideError && /approved_mb/.test(decideError.message)) ({ error: decideError } = await supabase.from("upload_requests").update({ status, decision_note: note }).eq("id", request.id));
    setBusy(null);
    if (decideError) return toast.error(`Couldn't answer the request. ${decideError.message}`);
    setRows((current) => current?.filter((row) => row.id !== request.id) ?? null);
    toast.success(status === "approved" ? `Approved up to ${chosen} MB. ${request.requester?.name ?? "They"} can upload it in the next 7 days.` : "Declined. They've been told.");
  }, [notes, sizes, ceiling]);

  return (
    <section aria-labelledby="admin-upload-requests">
      <BlockHead title="Larger uploads" id="admin-upload-requests" meta={rows?.length ? plural(rows.length, "request") : undefined} />
      {error ? (
        <p className="text-sm text-[var(--muted)]">
          {error}{" "}
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="font-medium text-[var(--accent-ink)] underline">
            Try again
          </button>
        </p>
      ) : rows === null ? null : rows.length === 0 ? (
        <EmptyState title="No requests right now." description="Members ask here when one file is over the size limit and can't be compressed." />
      ) : (
        <ul className="divide-y divide-[var(--rule)]">
          {rows.map((request) => (
            <li key={request.id} className="py-4 first:pt-0">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="min-w-0 text-sm text-[var(--text)]">
                  {request.requester ? (
                    <Link href={`/profile/${request.requester.id}`} className="font-medium hover:underline">
                      {request.requester.name}
                    </Link>
                  ) : (
                    "A member"
                  )}{" "}
                  <span className="text-[var(--muted)]">
                    wants to add <span className="text-[var(--text)]">{request.file_name}</span> ({formatBytes(request.file_size)}) to {request.kind === "paper" ? "Past Papers" : "the Vault"}
                  </span>
                </p>
                <span className="text-xs text-[var(--muted)]">{timeAgo(request.created_at)}</span>
              </div>
              <blockquote className="mt-2 rounded-[var(--radius-inner)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]">{request.reason}</blockquote>
              <AllowSize
                id={request.id}
                floor={Math.ceil(request.file_size / MB)}
                ceiling={ceiling}
                value={sizes[request.id] ?? String(suggestedMb(request.file_size, ceiling))}
                onChange={(value) => setSizes((current) => ({ ...current, [request.id]: value }))}
              />
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <Textarea
                  rows={1}
                  value={notes[request.id] ?? ""}
                  onChange={(event) => setNotes((current) => ({ ...current, [request.id]: event.target.value }))}
                  placeholder="Note to them (optional)"
                  maxLength={300}
                  aria-label={`Note to ${request.requester?.name ?? "the member"}`}
                  className="min-w-0 flex-1 basis-60"
                />
                <Button variant="secondary" onClick={() => void decide(request, "rejected")} disabled={busy !== null}>
                  Decline
                </Button>
                <Button onClick={() => void decide(request, "approved")} loading={busy === request.id}>
                  Approve
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** "Allow up to [ 44 ] MB", with a slider from the file's own size to the large-file limit. */
function AllowSize({ id, floor, ceiling, value, onChange }: { id: string; floor: number; ceiling: number; value: string; onChange: (value: string) => void }) {
  const number = Number(value);
  const bad = !Number.isInteger(number) || number < floor || number > ceiling;
  if (floor > ceiling) {
    return <p className="mt-3 text-xs text-[var(--negative)]">This file is bigger than the {ceiling} MB approval limit. Raise it under System, Fair-use limits, to approve it.</p>;
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      <label htmlFor={`allow-${id}`} className="text-sm text-[var(--text)]">
        Allow up to
      </label>
      <div className="flex items-center gap-1.5">
        <Input
          id={`allow-${id}`}
          type="number"
          inputMode="numeric"
          min={floor}
          max={ceiling}
          value={value}
          error={bad}
          onChange={(event) => onChange(event.target.value)}
          className="w-20 tabular"
        />
        <span className="text-xs text-[var(--muted)]">MB</span>
      </div>
      <input
        type="range"
        min={floor}
        max={ceiling}
        value={bad ? floor : number}
        onChange={(event) => onChange(event.target.value)}
        aria-label="Size allowed for this file, in MB"
        className="min-w-32 flex-1 accent-[var(--accent)]"
      />
      <span className="w-full text-xs text-[var(--muted)]">
        {bad ? `Between ${floor} and ${ceiling} MB.` : `For this one file, within 7 days. The upper end is your large-file limit (${ceiling} MB).`}
      </span>
    </div>
  );
}
