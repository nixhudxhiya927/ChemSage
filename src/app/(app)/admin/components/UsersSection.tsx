"use client";

import { useMemo, useState } from "react";
import { Ban, Check, Shield, ShieldOff, UserCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Input";
import { Missing } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";
import { int, plural, type ApproveFn, type RejectFn, type Source } from "./adminData";
import { BlockHead, RowMenu, RulesSkeleton, SearchField, SourceError, type MenuItem } from "./shared";

interface UsersProps {
  profiles: Source<Profile[]>;
  me: Profile;
  leaving: ReadonlySet<string>;
  onApprove: ApproveFn;
  onReject: RejectFn;
  /** Bans and role changes are logged by a database trigger; this reloads the audit log */
  onChanged: () => void;
}

type StatusFilter = "all" | "active" | "pending" | "banned";
type SortKey = "name" | "roll" | "joined" | "active";

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "Every status" },
  { value: "active", label: "Active" },
  { value: "pending", label: "Waiting for approval" },
  { value: "banned", label: "Banned" },
];

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: "name", label: "Name" },
  { value: "roll", label: "Roll number" },
  { value: "joined", label: "Newest first" },
  { value: "active", label: "Last active" },
];

/**
 * Users: who has access? One row per account with its email, a single status mark, and a row
 * menu holding the actions the admin API supports (approve, reject, make or remove admin, ban
 * and unban).
 */
export default function UsersSection({ profiles, me, leaving, onApprove, onReject, onChanged }: UsersProps) {
  const [search, setSearch] = useState("");
  const [programme, setProgramme] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<SortKey>("name");
  const [banning, setBanning] = useState<Profile | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const setProfiles = profiles.set;

  const rows = useMemo(() => {
    if (!profiles.data) return null;
    const query = search.trim().toLowerCase();
    const list = profiles.data.filter((person) => {
      if (programme !== "all" && person.programme !== programme) return false;
      if (status !== "all" && person.status !== status) return false;
      if (!query) return true;
      return (
        person.name.toLowerCase().includes(query) ||
        (person.roll_no || "").toLowerCase().includes(query) ||
        (person.email || "").toLowerCase().includes(query)
      );
    });
    return list.sort((a, b) => {
      if (sort === "roll") return (a.roll_no || "").localeCompare(b.roll_no || "", undefined, { numeric: true });
      if (sort === "joined") return new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime() || a.name.localeCompare(b.name);
      if (sort === "active") return new Date(b.last_active ?? 0).getTime() - new Date(a.last_active ?? 0).getTime() || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });
  }, [profiles.data, search, programme, status, sort]);

  const filtered = search.trim() !== "" || programme !== "all" || status !== "all";

  /* ─── Actions the admin API supports ─── */

  const setStatusOf = async (person: Profile, next: "active" | "banned") => {
    setBusyId(person.id);
    const { error } = await supabase.rpc("admin_update_user_status", { target_user_id: person.id, new_status: next });
    setBusyId(null);
    if (error) {
      toast.error(`Couldn't ${next === "banned" ? "ban" : "unban"} ${person.name}.`, { description: error.message });
      return false;
    }
    setProfiles((current) => current.map((candidate) => (candidate.id === person.id ? { ...candidate, status: next } : candidate)));
    toast.success(`${next === "banned" ? "Banned" : "Unbanned"} ${person.name}.`);
    onChanged();
    return true;
  };

  const toggleAdmin = async (person: Profile) => {
    const next = person.role === "admin" ? "student" : "admin";
    setBusyId(person.id);
    const { error } = await supabase.rpc("admin_update_user_role", { target_user_id: person.id, new_role: next });
    setBusyId(null);
    if (error) {
      toast.error(`Couldn't change ${person.name}'s role.`, { description: error.message });
      return;
    }
    setProfiles((current) => current.map((candidate) => (candidate.id === person.id ? { ...candidate, role: next } : candidate)));
    toast.success(next === "admin" ? `Made ${person.name} an admin.` : `Removed ${person.name} as admin.`);
    onChanged();
  };

  const confirmBan = async () => {
    if (!banning) return;
    const done = await setStatusOf(banning, "banned");
    if (done) setBanning(null);
  };

  const menuFor = (person: Profile): MenuItem[] => {
    if (person.id === me.id) return [];
    if (person.status === "pending") {
      return [
        { label: "Approve", icon: Check, onSelect: () => void onApprove([person]) },
        { label: "Reject", icon: X, danger: true, onSelect: () => onReject(person) },
      ];
    }
    return [
      person.role === "admin"
        ? { label: "Remove as admin", icon: ShieldOff, onSelect: () => void toggleAdmin(person) }
        : { label: "Make admin", icon: Shield, onSelect: () => void toggleAdmin(person) },
      person.status === "banned"
        ? { label: "Unban", icon: UserCheck, onSelect: () => void setStatusOf(person, "active") }
        : { label: "Ban", icon: Ban, danger: true, onSelect: () => setBanning(person) },
    ];
  };

  const clear = () => {
    setSearch("");
    setProgramme("all");
    setStatus("all");
  };

  return (
    <section aria-labelledby="admin-users">
      <BlockHead
        title="Users"
        id="admin-users"
        meta={rows ? (filtered ? `${int(rows.length)} of ${int(profiles.data?.length ?? 0)}` : plural(rows.length, "person", "people")) : undefined}
      />

      <div className="mb-3 grid grid-cols-2 gap-2 @min-[640px]:flex @min-[640px]:flex-wrap @min-[640px]:items-center">
        <SearchField
          value={search}
          onChange={setSearch}
          label="Search users"
          placeholder="Name, roll number or email"
          className="col-span-2 @min-[640px]:w-72 @min-[640px]:flex-none"
        />
        <Select value={programme} onChange={(event) => setProgramme(event.target.value)} aria-label="Programme" wrapperClassName="@min-[640px]:w-40">
          <option value="all">Every programme</option>
          <option value="BS">BS</option>
          <option value="MSc">MSc</option>
          <option value="PhD">PhD</option>
        </Select>
        <Select value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)} aria-label="Status" wrapperClassName="@min-[640px]:w-52">
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        <Select
          value={sort}
          onChange={(event) => setSort(event.target.value as SortKey)}
          aria-label="Sort by"
          wrapperClassName="col-span-2 @min-[640px]:ml-auto @min-[640px]:w-44"
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {`Sort by ${option.label.toLowerCase()}`}
            </option>
          ))}
        </Select>
      </div>

      <SourceError source={profiles} what="users" className="mb-3" />

      {!rows && !profiles.error ? <RulesSkeleton count={6} label="Loading users" /> : null}

      {rows && !rows.length ? (
        filtered ? (
          <EmptyState
            title={search.trim() ? `No one matches "${search.trim()}".` : "No one matches these filters."}
            action={
              <Button variant="secondary" size="sm" onClick={clear}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState title="No accounts yet." />
        )
      ) : null}

      {rows && rows.length ? (
        <>
          {/* Tablet and desktop */}
          <div className="hidden @min-[640px]:block">
            <table>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col" className="hidden @min-[900px]:table-cell">
                    Programme
                  </th>
                  <th scope="col" className="hidden @min-[900px]:table-cell">
                    Batch
                  </th>
                  <th scope="col" className="hidden @min-[900px]:table-cell">
                    Role
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col" className="hidden @min-[1000px]:table-cell">
                    Email
                  </th>
                  <th scope="col" className="n">
                    Last active
                  </th>
                  <th scope="col" className="w-14">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((person) => {
                  const busy = busyId === person.id || leaving.has(person.id);
                  return (
                    <tr key={person.id} aria-busy={busy || undefined} className={cn("transition-opacity duration-[var(--t-ui)] ease-[var(--ease-out)]", busy && "opacity-50")}>
                      <td className="py-0">
                        <span className="flex min-h-[var(--row-height)] items-center gap-3">
                          <Avatar name={person.name} src={person.avatar_url} size={32} />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-[var(--text)]">
                              {person.name}
                              {person.id === me.id ? <span className="font-normal text-[var(--muted)]"> (you)</span> : null}
                            </span>
                            <span className="block truncate text-xs text-[var(--muted)] tabular">{person.roll_no}</span>
                          </span>
                        </span>
                      </td>
                      <td className="hidden text-[var(--muted)] @min-[900px]:table-cell">{person.programme || <Missing />}</td>
                      <td className="hidden tabular text-[var(--muted)] @min-[900px]:table-cell">{person.batch_year || <Missing />}</td>
                      <td className="hidden text-[var(--muted)] @min-[900px]:table-cell">{person.role === "admin" ? "Admin" : "Student"}</td>
                      <td>
                        <StatusMark status={person.status} />
                      </td>
                      <td className="hidden max-w-[16rem] truncate text-[var(--muted)] @min-[1000px]:table-cell">
                        {person.email ? (
                          <a href={`mailto:${person.email}`} className="hover:text-[var(--accent-ink)] hover:underline">
                            {person.email}
                          </a>
                        ) : (
                          <Missing label="No email" />
                        )}
                      </td>
                      <td className="n whitespace-nowrap text-[var(--muted)]">
                        {person.last_active ? <time dateTime={person.last_active}>{timeAgo(person.last_active)}</time> : <Missing label="Never" />}
                      </td>
                      <td className="py-0 pr-0">
                        <RowMenu label={`Actions for ${person.name}`} items={menuFor(person)} disabledLabel="You can't change your own account here" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Phone: identity on line 1, the rest on line 2 */}
          <ul className="border-t border-[var(--border)] @min-[640px]:hidden" aria-label="Users">
            {rows.map((person) => {
              const busy = busyId === person.id || leaving.has(person.id);
              return (
                <li key={person.id} className={cn("flex items-center gap-3 border-b border-[var(--rule)] py-2.5", busy && "opacity-50")}>
                  <Avatar name={person.name} src={person.avatar_url} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--text)]">{person.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted)]">
                      <span className="tabular">
                        {[person.roll_no, person.role === "admin" ? "Admin" : "", person.last_active ? timeAgo(person.last_active) : ""].filter(Boolean).join(", ")}
                      </span>
                      <StatusMark status={person.status} small />
                    </p>
                  </div>
                  <RowMenu label={`Actions for ${person.name}`} items={menuFor(person)} disabledLabel="You can't change your own account here" />
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      <ConfirmDialog
        open={banning !== null}
        onClose={() => (busyId ? undefined : setBanning(null))}
        onConfirm={() => void confirmBan()}
        loading={banning !== null && busyId === banning.id}
        title={banning ? `Ban ${banning.name}?` : "Ban"}
        description={banning ? `${banning.name} (${banning.roll_no}) can't sign in until you unban them from this list.` : ""}
        confirmLabel="Ban"
      />
    </section>
  );
}

/** One status mark per row: a warning pill while waiting, a pill when banned, the word Active otherwise. */
function StatusMark({ status, small }: { status: Profile["status"]; small?: boolean }) {
  if (status === "pending") return <Badge variant="warning">Waiting</Badge>;
  if (status === "banned") return <Badge variant="neutral">Banned</Badge>;
  return <span className={cn(small ? "text-xs" : "text-sm", "text-[var(--muted)]")}>Active</span>;
}
