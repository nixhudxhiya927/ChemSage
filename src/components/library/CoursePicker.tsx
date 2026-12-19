"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Portal, layerRoot, useAnchored, useLayer, useOutsidePress } from "@/components/ui/Layer";
import { supabase } from "@/lib/supabase";
import { COURSE_CODE_PATTERN, SEMESTERS, courseLabel, normaliseCode } from "@/lib/library";
import type { Course } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Choose a course from the catalogue by code or name. When the code someone types is not
 * there yet, they can add it in place (code, name, semester); admins tidy the catalogue later.
 */
export function CoursePicker({
  courses,
  value,
  onChange,
  onCourseAdded,
  semesterHint,
  inputId,
}: {
  courses: Course[];
  value: string | null;
  onChange: (course: Course | null) => void;
  onCourseAdded: (course: Course) => void;
  semesterHint?: number | null;
  inputId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [root, setRoot] = useState<Element | null>(null);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = courses.find((course) => course.code === value) ?? null;

  /** Opens the list, floating above the dialog it is in (never clipped by it). */
  const show = () => {
    if (!open) setRoot(layerRoot(wrapRef.current));
    setOpen(true);
  };

  useLayer(open, () => setOpen(false));
  useOutsidePress(open, [wrapRef, panelRef], () => setOpen(false));
  useAnchored(open, fieldRef, panelRef, { matchWidth: true, maxHeight: 360 });

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase().replace(/\s+/g, "");
    const list = needle
      ? courses.filter((course) => `${course.code}${course.name}`.toLowerCase().replace(/\s+/g, "").includes(needle))
      : courses;
    // Courses of the chosen semester first
    return [...list].sort((a, b) => Number(b.semester === semesterHint) - Number(a.semester === semesterHint) || a.code.localeCompare(b.code)).slice(0, 50);
  }, [courses, query, semesterHint]);

  const typedCode = normaliseCode(query);
  const canAdd = COURSE_CODE_PATTERN.test(typedCode) && !courses.some((course) => course.code === typedCode);

  if (adding) {
    return (
      <NewCourseForm
        initialCode={COURSE_CODE_PATTERN.test(typedCode) ? typedCode : ""}
        initialSemester={semesterHint ?? null}
        existing={courses}
        onCancel={() => setAdding(false)}
        onAdded={(course) => {
          onCourseAdded(course);
          onChange(course);
          setAdding(false);
          setQuery("");
        }}
      />
    );
  }

  return (
    <div ref={wrapRef} className="relative">
      <div ref={fieldRef} className="relative">
        <Input
          id={inputId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={selected ? courseLabel(selected) : "Search by code or name, e.g. CY1020"}
          value={open ? query : selected ? courseLabel(selected) : ""}
          onFocus={() => {
            show();
            setQuery("");
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            show();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (matches[0]) {
                onChange(matches[0]);
                setOpen(false);
              } else if (canAdd) {
                setOpen(false);
                setAdding(true);
              }
            }
          }}
          className="pr-16"
        />
        <span className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center">
          {selected ? (
            <button type="button" aria-label="Clear course" onClick={() => onChange(null)} className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]">
              <X size={15} />
            </button>
          ) : null}
          <ChevronDown size={16} className="pointer-events-none mx-1 text-[var(--muted)]" />
        </span>
      </div>

      {open ? (
        <Portal container={root}>
          <div
            ref={panelRef}
            style={{ position: "fixed", top: 0, left: 0 }}
            className="z-[100] flex animate-scale-in flex-col overflow-hidden rounded-[var(--radius-lg)] bg-[var(--overlay)] shadow-[var(--elev-lg)]"
          >
            <ul id={listId} role="listbox" className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1.5">
              {matches.length === 0 ? <li className="px-4 py-3 text-sm text-[var(--muted)]">No course matches “{query}”.</li> : null}
              {matches.map((course) => (
                <li key={course.code} role="option" aria-selected={course.code === value}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(course);
                      setOpen(false);
                    }}
                    className="flex min-h-10 w-full items-center gap-3 px-4 py-2 text-left text-sm hover:bg-[var(--hover)]"
                  >
                    <span className="w-16 shrink-0 font-medium tabular text-[var(--text)]">{course.code}</span>
                    <span className="min-w-0 flex-1 truncate text-[var(--muted)]">{course.name !== course.code ? course.name : "No name yet"}</span>
                    {course.semester ? <span className="shrink-0 text-xs text-[var(--faint)]">Sem {course.semester}</span> : null}
                    {course.code === value ? <Check size={15} className="shrink-0 text-[var(--accent)]" /> : null}
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setAdding(true);
              }}
              className="flex min-h-11 w-full shrink-0 items-center gap-2.5 border-t border-[var(--rule)] px-4 text-left text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--hover)]"
            >
              <Plus size={16} />
              {canAdd ? `Add ${typedCode} as a new course` : "Course not listed? Add it"}
            </button>
          </div>
        </Portal>
      ) : null}
    </div>
  );
}

function NewCourseForm({
  initialCode,
  initialSemester,
  existing,
  onCancel,
  onAdded,
}: {
  initialCode: string;
  initialSemester: number | null;
  existing: Course[];
  onCancel: () => void;
  onAdded: (course: Course) => void;
}) {
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState("");
  const [semester, setSemester] = useState<number | null>(initialSemester);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const ids = useId();

  const submit = async () => {
    const clean = normaliseCode(code);
    if (!COURSE_CODE_PATTERN.test(clean)) return setError("A course code looks like CY1020: two to four letters, then three or four digits.");
    if (existing.some((course) => course.code === clean)) return setError(`${clean} is already in the catalogue.`);
    if (name.trim().length < 2) return setError("Give the course its name, e.g. Organic Chemistry I.");
    setSaving(true);
    const { data, error: insertError } = await supabase.from("courses").insert({ code: clean, name: name.trim(), semester }).select().single();
    setSaving(false);
    if (insertError) return setError(insertError.message);
    onAdded(data as Course);
  };

  return (
    <div className="animate-scale-in rounded-[var(--radius-inner)] bg-[var(--surface)] p-4">
      <p className="text-sm font-medium text-[var(--text)]">New course</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)_7rem]">
        <label className="block">
          <span className="mb-1 block text-xs text-[var(--muted)]" id={`${ids}-c`}>
            Code
          </span>
          <Input aria-labelledby={`${ids}-c`} value={code} onChange={(event) => setCode(event.target.value)} placeholder="CY1020" autoFocus />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-[var(--muted)]" id={`${ids}-n`}>
            Name
          </span>
          <Input aria-labelledby={`${ids}-n`} value={name} onChange={(event) => setName(event.target.value)} placeholder="Organic Chemistry I" maxLength={120} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-[var(--muted)]" id={`${ids}-s`}>
            Semester
          </span>
          <Select aria-labelledby={`${ids}-s`} value={semester ?? ""} onChange={(event) => setSemester(event.target.value ? Number(event.target.value) : null)}>
            <option value="">Any</option>
            {SEMESTERS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {error ? <p className={cn("mt-2 text-xs text-[var(--negative)]")}>{error}</p> : null}
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" onClick={submit} loading={saving}>
          Add course
        </Button>
      </div>
    </div>
  );
}
