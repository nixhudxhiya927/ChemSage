"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Search, X } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorBlock, LoadingCard, LockedScreen, Skeleton } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Input";
import { ChipGroup, PageHeader } from "@/components/ui/Kit";
import { currentSemester, searchPattern } from "@/lib/library";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { useAuth } from "@/providers/AuthProvider";
import { ContactAction, CopyButton, MailIcon, PhoneIcon, WhatsAppIcon, formatPhone, mailHref, telHref, whatsappHref } from "./_parts/contact";

const PAGE = 30;

type Person = Pick<Profile, "id" | "name" | "roll_no" | "programme" | "batch_year" | "email" | "avatar_url" | "role" | "bio">;
type Programme = "all" | "BS" | "MSc" | "PhD";
type SortKey = "name" | "roll" | "batch";

const PROGRAMMES: Array<{ value: Programme; label: string }> = [
  { value: "all", label: "Everyone" },
  { value: "BS", label: "BS" },
  { value: "MSc", label: "MSc" },
  { value: "PhD", label: "PhD" },
];

const SORTS: Array<{ value: SortKey; label: string }> = [
  { value: "name", label: "Name" },
  { value: "roll", label: "Roll number" },
  { value: "batch", label: "Newest batch" },
];

const COLUMNS = "id, name, roll_no, programme, batch_year, email, avatar_url, role, bio";

/** Typing settles for a moment before the directory is asked again. */
function useDebounced<T>(value: T, ms = 220) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/**
 * People: everyone active in the department, searchable by name or roll number and
 * filtered by programme and batch. Each person carries their institute email and, when
 * they have chosen to share it, a phone number with call and WhatsApp actions.
 */
export default function PeoplePage() {
  const { profile } = useAuth();
  if (!profile) return <LoadingCard title="Loading people" />;
  if (profile.status !== "active") {
    return <LockedScreen title="People" description="The directory opens once an admin approves your account." />;
  }
  return <Directory meId={profile.id} />;
}

function Directory({ meId }: { meId: string }) {
  const [query, setQuery] = useState("");
  const [programme, setProgramme] = useState<Programme>("all");
  const [batch, setBatch] = useState<string>("all");
  const [sort, setSort] = useState<SortKey>("name");
  const [batches, setBatches] = useState<number[]>([]);

  const [people, setPeople] = useState<Person[]>([]);
  const [phones, setPhones] = useState<Map<string, { phone: string; visible: boolean }>>(() => new Map());
  const [total, setTotal] = useState<number | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  const settledQuery = useDebounced(query.trim());

  // Batch years that have members, for the filter
  useEffect(() => {
    let alive = true;
    supabase
      .from("profiles")
      .select("batch_year")
      .eq("status", "active")
      .then(({ data }) => {
        if (!alive || !Array.isArray(data)) return;
        const years = [...new Set((data as Array<{ batch_year: number }>).map((row) => row.batch_year).filter(Boolean))].sort((a, b) => b - a);
        setBatches(years);
      });
    return () => {
      alive = false;
    };
  }, []);

  const fetchPage = useCallback(
    async (from: number) => {
      let request = supabase.from("profiles").select(COLUMNS, { count: "exact" }).eq("status", "active");
      if (programme !== "all") request = request.eq("programme", programme);
      if (batch !== "all") request = request.eq("batch_year", Number(batch));
      if (settledQuery) {
        const pattern = searchPattern(settledQuery);
        request = request.or(`name.ilike.${pattern},roll_no.ilike.${pattern}`);
      }
      if (sort === "roll") request = request.order("roll_no", { ascending: true });
      else if (sort === "batch") request = request.order("batch_year", { ascending: false }).order("name", { ascending: true });
      else request = request.order("name", { ascending: true });
      const { data, error, count } = await request.range(from, from + PAGE - 1);
      if (error) throw error;
      const rows = (data ?? []) as Person[];

      // Phone numbers: row-level security returns only the ones their owners share (and your own)
      const ids = rows.map((row) => row.id);
      const found = new Map<string, { phone: string; visible: boolean }>();
      if (ids.length) {
        const contacts = await supabase.from("profile_contacts").select("user_id, phone, phone_visible").in("user_id", ids);
        for (const row of (contacts.data ?? []) as Array<{ user_id: string; phone: string | null; phone_visible: boolean }>) {
          if (row.phone) found.set(row.user_id, { phone: row.phone, visible: row.phone_visible });
        }
      }
      return { rows, count: count ?? null, found };
    },
    [programme, batch, settledQuery, sort],
  );

  useEffect(() => {
    let alive = true;
    setState("loading");
    fetchPage(0).then(
      ({ rows, count, found }) => {
        if (!alive) return;
        setPeople(rows);
        setPhones(found);
        setTotal(count);
        setState("ready");
      },
      () => {
        if (alive) setState("error");
      },
    );
    return () => {
      alive = false;
    };
  }, [fetchPage, attempt]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const { rows, count, found } = await fetchPage(people.length);
      setPeople((current) => [...current, ...rows.filter((row) => !current.some((other) => other.id === row.id))]);
      setPhones((current) => new Map([...current, ...found]));
      setTotal(count);
    } catch {
      // The button stays, so the person can try again
    } finally {
      setLoadingMore(false);
    }
  };

  const filtered = programme !== "all" || batch !== "all" || Boolean(settledQuery);
  const clearAll = () => {
    setQuery("");
    setProgramme("all");
    setBatch("all");
  };

  const finding = useMemo(() => {
    if (total == null) return null;
    const people = `${total.toLocaleString("en-IN")} ${total === 1 ? "person" : "people"}`;
    return filtered ? `${people} match.` : `${people} in the department. Search by name or roll number.`;
  }, [total, filtered]);

  return (
    <div>
      <PageHeader title="People" finding={finding ?? "Everyone in the department, with their contact details."} />

      <div className="sticky top-0 z-10 -mx-[var(--page-pad)] mb-4 bg-[color-mix(in_srgb,var(--ground)_92%,transparent)] px-[var(--page-pad)] pb-2 pt-1 backdrop-blur-xl">
        <div className="relative">
          <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name or roll number"
            aria-label="Search people"
            className="h-12 w-full rounded-[var(--radius-control)] bg-[var(--surface)] pl-11 pr-12 text-[15px] text-[var(--text)] outline-none transition-shadow duration-[var(--t-hover)] placeholder:text-[var(--faint)] focus:bg-[var(--ground)] focus:shadow-[inset_0_0_0_2px_var(--accent)] [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
              className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--text)]"
            >
              <X size={16} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          <ChipGroup label="Programme" options={PROGRAMMES} value={programme} onChange={setProgramme} />
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <Select aria-label="Batch" value={batch} onChange={(event) => setBatch(event.target.value)} wrapperClassName="w-40">
              <option value="all">All batches</option>
              {batches.map((year) => (
                <option key={year} value={String(year)}>
                  Batch {year}
                </option>
              ))}
            </Select>
            <Select aria-label="Sort by" value={sort} onChange={(event) => setSort(event.target.value as SortKey)} wrapperClassName="w-44">
              {SORTS.map((option) => (
                <option key={option.value} value={option.value}>
                  Sort: {option.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>

      {state === "error" && !people.length ? (
        <ErrorBlock what="the directory" onRetry={() => setAttempt((n) => n + 1)} />
      ) : state === "loading" && !people.length ? (
        <PeopleSkeleton />
      ) : !people.length ? (
        <EmptyState
          title={settledQuery ? `Nobody matches “${settledQuery}”.` : "Nobody matches these filters."}
          action={
            filtered ? (
              <Button variant="secondary" size="sm" onClick={clearAll}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <ul className={`stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3 ${state === "loading" ? "opacity-60 transition-opacity" : ""}`} aria-label="People" aria-busy={state === "loading"}>
            {people.map((person) => (
              <li key={person.id}>
                <PersonCard person={person} phone={phones.get(person.id)} isMe={person.id === meId} />
              </li>
            ))}
          </ul>
          {total != null && people.length < total ? (
            <div className="mt-6 flex justify-center">
              <Button variant="secondary" onClick={() => void loadMore()} loading={loadingMore}>
                Show more people
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function PersonCard({ person, phone, isMe }: { person: Person; phone?: { phone: string; visible: boolean }; isMe: boolean }) {
  const semester = person.programme === "BS" ? currentSemester(person.batch_year) : null;
  const identity = [person.programme && person.batch_year ? `${person.programme} ${person.batch_year}` : person.programme, semester ? `Semester ${semester}` : ""]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className="flex h-full flex-col rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--raised)] p-4 transition-[border-color] duration-[var(--t-hover)] hover:border-[var(--control-strong)]">
      <Link href={`/profile/${person.id}`} className="pressable -m-2 flex items-center gap-3 rounded-[var(--radius-inner)] p-2">
        <Avatar name={person.name} src={person.avatar_url} size={48} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-[15px] font-semibold text-[var(--text)]">{person.name}</span>
            {isMe ? <span className="pill accent">You</span> : person.role === "admin" ? <span className="pill">Admin</span> : null}
          </span>
          <span className="block truncate text-sm text-[var(--muted)]">
            <span className="tabular font-medium text-[var(--text)]">{person.roll_no}</span>
            {identity ? ` · ${identity}` : ""}
          </span>
        </span>
        <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-[var(--faint)]" />
      </Link>

      <dl className="mt-3 space-y-0.5 border-t border-[var(--rule)] pt-2 text-sm">
        {person.email ? (
          <div className="flex items-center gap-2">
            <dt className="sr-only">Email</dt>
            <MailIcon size={15} strokeWidth={1.7} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
            <dd className="min-w-0 flex-1 truncate">
              <a href={mailHref(person.email)} className="text-[var(--accent-ink)] hover:underline">
                {person.email}
              </a>
            </dd>
            <CopyButton value={person.email} what="email" className="-my-1.5 -mr-2" />
          </div>
        ) : null}
        {phone ? (
          <div className="flex items-center gap-2">
            <dt className="sr-only">Phone</dt>
            <PhoneIcon size={15} strokeWidth={1.7} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
            <dd className="min-w-0 flex-1 truncate tabular text-[var(--text)]">
              {formatPhone(phone.phone)}
              {isMe && !phone.visible ? <span className="ml-2 text-xs text-[var(--muted)]">Only you</span> : null}
            </dd>
            <CopyButton value={formatPhone(phone.phone)} what="phone number" className="-my-1.5 -mr-2" />
          </div>
        ) : null}
        {!person.email && !phone ? <p className="py-1.5 text-sm text-[var(--muted)]">No contact details shared.</p> : null}
      </dl>

      {person.email || phone ? (
        <div className="-mx-1 mt-auto flex flex-wrap pt-2">
          {person.email ? <ContactAction href={mailHref(person.email)} icon={MailIcon} label="Email" /> : null}
          {phone ? <ContactAction href={telHref(phone.phone)} icon={PhoneIcon} label="Call" /> : null}
          {phone ? <ContactAction href={whatsappHref(phone.phone)} icon={WhatsAppIcon} label="WhatsApp" external /> : null}
        </div>
      ) : null}
    </article>
  );
}

function PeopleSkeleton() {
  return (
    <div role="status" aria-label="Loading people" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} aria-hidden="true" className="rounded-[var(--radius-card)] border border-[var(--border)] p-4">
          <div className="flex items-center gap-3">
            <span className="h-12 w-12 shrink-0 rounded-full bg-[var(--rule)]" />
            <span className="min-w-0 flex-1">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-2 h-3 w-1/2" />
            </span>
          </div>
          <Skeleton className="mt-5 h-3 w-3/4" />
          <Skeleton className="mt-3 h-8 w-40 rounded-[var(--radius-control)]" />
        </div>
      ))}
    </div>
  );
}
