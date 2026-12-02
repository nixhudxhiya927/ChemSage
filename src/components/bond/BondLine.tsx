"use client";

/**
 * The bond-line day: ChemSAGE's timetable drawn the way chemists draw molecules.
 *
 *   single bond (one 2px line)          a lecture
 *   double bond (two 2px lines, 3px gap) a lab
 *   dashed bond (2px, 6/4 dash)         a tutorial
 *   hexagon outline (the mark's shape)  a deadline; with an inner ring when done, red when overdue
 *
 * Each class runs between two 5px "atoms" on a time axis. The only colour on the chart is the
 * 1px teal now-line (1.5px in dark), its dot and its time label. Elapsed bonds turn chart-3 grey
 * while their words stay muted ink. Lecture, lab and tutorial are never told apart by hue.
 *
 * Every bond and hexagon is a focusable target (a 44px box around the mark) with a tooltip on
 * hover and focus that Esc closes, and a visually hidden ordered list mirrors the chart.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { cn, clockOfMinutes } from "@/lib/utils";

export type BondKind = "Lecture" | "Lab" | "Tutorial";

export interface BondClass {
  id: string;
  /** Course short name: "CY1031 Physical Lab" */
  label: string;
  room?: string | null;
  /** Minutes since midnight */
  start: number;
  end: number;
  kind: BondKind;
  /** Extra words for the tooltip, such as "Added by Meera" */
  note?: string;
}

export interface BondDeadline {
  id: string;
  label: string;
  /** Minutes since midnight, or null for "sometime today": drawn on the axis-end tick */
  at?: number | null;
  state: "open" | "done" | "overdue";
}

/** Maps a stored class type onto its bond. Unknown types draw as a lecture. */
export function bondKindOf(type?: string | null): BondKind {
  if (type === "Lab") return "Lab";
  if (type === "Tutorial") return "Tutorial";
  return "Lecture";
}

export function describeClass(c: BondClass) {
  const room = c.room ? `, ${c.room}` : "";
  const note = c.note ? `. ${c.note}` : "";
  // Name the kind only when the course name does not already say it ("CY1031 Physical Lab" is a lab)
  const kind = c.kind === "Lecture" || c.label.toLowerCase().includes(c.kind.toLowerCase()) ? "" : ` ${c.kind.toLowerCase()}`;
  return `${c.label}${kind}${room}, ${clockOfMinutes(c.start)} to ${clockOfMinutes(c.end)}${note}`;
}

/* ═══ Marks ═══════════════════════════════════════════════════════════════════ */

/** A bond from (x1, y) to (x2, y), or vertical from (x, y1) to (x, y2) when `vertical`. */
function BondMark({
  kind,
  a,
  b,
  at,
  colour,
  vertical = false,
}: {
  kind: BondKind;
  a: number;
  b: number;
  at: number;
  colour: string;
  vertical?: boolean;
}) {
  const line = (offset: number, dash?: string) =>
    vertical ? (
      <line x1={at + offset} y1={a} x2={at + offset} y2={b} stroke={colour} strokeWidth={2} strokeDasharray={dash} />
    ) : (
      <line x1={a} y1={at + offset} x2={b} y2={at + offset} stroke={colour} strokeWidth={2} strokeDasharray={dash} />
    );
  const atom = (pos: number) =>
    vertical ? <circle cx={at + (kind === "Lab" ? 0.5 : 0)} cy={pos} r={2.5} fill={colour} /> : <circle cx={pos} cy={at + (kind === "Lab" ? 0.5 : 0)} r={2.5} fill={colour} />;
  return (
    <g>
      {kind === "Lab" ? (
        <>
          {line(-2)}
          {line(3)}
        </>
      ) : kind === "Tutorial" ? (
        line(0, "6 4")
      ) : (
        line(0)
      )}
      {atom(a)}
      {atom(b)}
    </g>
  );
}

const HEX_ANGLES = [-90, -30, 30, 90, 150, 210];

function hexPath(cx: number, cy: number, r: number) {
  return (
    HEX_ANGLES.map((deg, i) => {
      const rad = (deg * Math.PI) / 180;
      return `${i ? "L" : "M"}${(cx + r * Math.cos(rad)).toFixed(2)} ${(cy + r * Math.sin(rad)).toFixed(2)}`;
    }).join(" ") + " Z"
  );
}

function HexMark({ cx, cy, state }: { cx: number; cy: number; state: BondDeadline["state"] }) {
  const colour = state === "overdue" ? "var(--negative)" : "var(--chart-1)";
  return (
    <g>
      <path d={hexPath(cx, cy, 5.5)} fill="var(--raised)" stroke={colour} strokeWidth={1.5} strokeLinejoin="round" />
      {state === "done" ? <circle cx={cx} cy={cy} r={2.2} fill="none" stroke={colour} strokeWidth={1.2} /> : null}
    </g>
  );
}

/** One bond drawn small, for a type picker or a key: the mark itself, in ink. */
export function BondSwatch({ kind, width = 28, className }: { kind: BondKind; width?: number; className?: string }) {
  return (
    <svg width={width} height="10" viewBox={`0 0 ${width} 10`} aria-hidden="true" className={className}>
      <BondMark kind={kind} a={3} b={width - 3} at={5} colour="currentColor" />
    </svg>
  );
}

/** A deadline hexagon drawn small: open, done (inner ring) or overdue (red). */
export function HexSwatch({ state = "open", className }: { state?: BondDeadline["state"]; className?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className={className}>
      <HexMark cx={7} cy={7} state={state} />
    </svg>
  );
}

/** The legend: each swatch is the mark itself, scaled down, for the kinds on screen only. */
export function BondLegend({ kinds, deadline, className }: { kinds: BondKind[]; deadline?: boolean; className?: string }) {
  const order: BondKind[] = ["Lecture", "Lab", "Tutorial"];
  const shown = order.filter((k) => kinds.includes(k));
  if (!shown.length && !deadline) return null;
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[var(--muted)]", className)}>
      {shown.map((kind) => (
        <li key={kind} className="flex items-center gap-2">
          <svg width="24" height="10" viewBox="0 0 24 10" aria-hidden="true">
            <BondMark kind={kind} a={3} b={21} at={kind === "Lab" ? 5 : 5} colour="var(--chart-1)" />
          </svg>
          {kind}
        </li>
      ))}
      {deadline ? (
        <li className="flex items-center gap-2">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <HexMark cx={7} cy={7} state="open" />
          </svg>
          Deadline
        </li>
      ) : null}
    </ul>
  );
}

/* ═══ Tooltip ═════════════════════════════════════════════════════════════════ */

interface TipState {
  x: number;
  y: number;
  text: string;
}

function useTip() {
  const [tip, setTip] = useState<TipState | null>(null);
  useEffect(() => {
    if (!tip) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setTip(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [tip]);
  return [tip, setTip] as const;
}

function Tip({ tip, width }: { tip: TipState | null; width: number }) {
  if (!tip) return null;
  const left = Math.min(Math.max(tip.x, 8), Math.max(8, width - 8));
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full animate-fade-in whitespace-nowrap rounded-[var(--radius-sm)] bg-[var(--overlay)] px-2.5 py-1.5 text-xs text-[var(--text)] shadow-[var(--elev-md)]"
      style={{ left, top: tip.y - 6 }}
    >
      {tip.text}
    </div>
  );
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    setWidth(node.clientWidth);
    if (!("ResizeObserver" in window)) return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A focusable target around a mark: a 44px box at least, transparent, with the tooltip. */
function Target({
  x,
  y,
  w,
  h,
  label,
  onShow,
  onHide,
  onActivate,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  onShow: () => void;
  onHide: () => void;
  onActivate?: () => void;
}) {
  const width = Math.max(44, w);
  const height = Math.max(44, h);
  return (
    <g
      role={onActivate ? "button" : "img"}
      tabIndex={0}
      aria-label={label}
      className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[var(--text)] [&:focus-visible>rect]:[stroke-width:2]"
      onMouseEnter={onShow}
      onMouseLeave={onHide}
      onFocus={onShow}
      onBlur={onHide}
      onClick={onActivate}
      onKeyDown={(event) => {
        if (onActivate && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onActivate();
        }
      }}
    >
      <rect x={x + (w - width) / 2} y={y + (h - height) / 2} width={width} height={height} rx={8} fill="transparent" stroke="transparent" />
    </g>
  );
}

/* ═══ One day ═════════════════════════════════════════════════════════════════ */

interface BondDayProps {
  classes: BondClass[];
  deadlines?: BondDeadline[];
  /** Minutes since midnight, or null to draw no now-line (another day) */
  now?: number | null;
  startHour?: number;
  endHour?: number;
  /** Accessible name of the chart, such as "Wednesday 2 December" */
  dayLabel: string;
  onSelectClass?: (c: BondClass) => void;
  onSelectDeadline?: (d: BondDeadline) => void;
  /** Hide the legend when the surrounding block draws its own */
  legend?: boolean;
  /** Pixels per hour on the vertical (phone) axis */
  verticalPxPerHour?: number;
  /** Width under which the day turns vertical */
  verticalBelow?: number;
  className?: string;
}

const H = {
  nowLabel: 12,
  top: 22,
  name: 40,
  room: 56,
  bond: 76,
  times: 98,
  deadline: 136,
  gridBottom: 152,
  ticks: 172,
  height: 180,
};

function axisRange(classes: BondClass[], startHour: number, endHour: number) {
  const start = startHour * 60;
  const latest = Math.max(endHour * 60, ...classes.map((c) => Math.ceil(c.end / 60) * 60));
  const earliest = Math.min(start, ...classes.map((c) => Math.floor(c.start / 60) * 60));
  return [earliest, latest] as const;
}

export function BondDay({
  classes,
  deadlines = [],
  now = null,
  startHour = 8,
  endHour = 19,
  dayLabel,
  onSelectClass,
  onSelectDeadline,
  legend = true,
  verticalPxPerHour = 48,
  verticalBelow = 480,
  className,
}: BondDayProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useTip();
  const listId = useId();
  const sorted = useMemo(() => [...classes].sort((a, b) => a.start - b.start), [classes]);
  const [axisStart, axisEnd] = axisRange(sorted, startHour, endHour);
  const vertical = width > 0 && width < verticalBelow;
  const kinds = Array.from(new Set(sorted.map((c) => c.kind)));
  const clampedNow = now == null ? null : Math.min(Math.max(now, axisStart), axisEnd);

  const show = useCallback((x: number, y: number, text: string) => setTip({ x, y, text }), [setTip]);
  const hide = useCallback(() => setTip(null), [setTip]);

  const srList = (
    <ol id={listId} className="sr-only">
      {sorted.map((c) => (
        <li key={c.id}>{describeClass(c)}</li>
      ))}
      {deadlines.map((d) => (
        <li key={d.id}>
          Deadline: {d.label}
          {d.at != null ? ` at ${clockOfMinutes(d.at)}` : ""}
          {d.state === "done" ? ", done" : d.state === "overdue" ? ", overdue" : ""}
        </li>
      ))}
      {now != null ? <li>Now {clockOfMinutes(now)}</li> : null}
    </ol>
  );

  let chart: React.ReactNode = <div style={{ height: H.height }} />;

  if (width > 0 && !vertical) {
    const padL = 8;
    const padR = 14;
    const span = axisEnd - axisStart;
    const x = (m: number) => padL + ((m - axisStart) / span) * (width - padL - padR);
    const hours: number[] = [];
    for (let m = axisStart; m <= axisEnd; m += 60) hours.push(m);
    const labelStep = hours.length > 8 ? 2 : 1;
    const undated = deadlines.filter((d) => d.at == null);

    chart = (
      <svg width={width} height={H.height} role="img" aria-labelledby={listId} className="block overflow-visible">
        {hours.map((m) => (
          <line key={m} x1={Math.round(x(m)) + 0.5} x2={Math.round(x(m)) + 0.5} y1={H.top} y2={H.gridBottom} stroke="var(--rule)" strokeWidth={1} />
        ))}
        {hours.map((m, i) =>
          i % labelStep === 0 ? (
            <text key={`t${m}`} x={x(m)} y={H.ticks} textAnchor={i === 0 ? "start" : "middle"} className="fill-[var(--muted)] text-xs tabular">
              {clockOfMinutes(m)}
            </text>
          ) : null,
        )}

        {sorted.map((c) => {
          const elapsed = now != null && c.end <= now;
          const colour = elapsed ? "var(--chart-3)" : "var(--chart-1)";
          const x1 = Math.round(x(c.start));
          const x2 = Math.round(x(c.end));
          return (
            <g key={c.id}>
              <text x={x1} y={H.name} className={cn("text-sm font-medium", elapsed ? "fill-[var(--muted)]" : "fill-[var(--text)]")}>
                {c.label}
              </text>
              {c.room ? (
                <text x={x1} y={H.room} className="fill-[var(--muted)] text-xs">
                  {c.room}
                </text>
              ) : null}
              <BondMark kind={c.kind} a={x1} b={x2} at={H.bond} colour={colour} />
              <text x={x1} y={H.times} className="fill-[var(--muted)] text-xs tabular">
                {clockOfMinutes(c.start)} to {clockOfMinutes(c.end)}
              </text>
              <Target
                x={x1}
                y={H.bond - 22}
                w={x2 - x1}
                h={44}
                label={describeClass(c)}
                onShow={() => show((x1 + x2) / 2, H.bond - 12, describeClass(c))}
                onHide={hide}
                onActivate={onSelectClass ? () => onSelectClass(c) : undefined}
              />
            </g>
          );
        })}

        {deadlines.map((d) => {
          const stackIndex = d.at == null ? undated.indexOf(d) : 0;
          const cx = d.at == null ? x(axisEnd) : x(d.at);
          const cy = H.deadline + stackIndex * 12;
          const words = `${d.label}${d.state === "overdue" ? ", overdue" : d.state === "done" ? ", done" : ""}`;
          return (
            <g key={d.id}>
              <text x={cx - 12} y={cy + 4} textAnchor="end" className={cn("text-xs", d.state === "overdue" ? "fill-[var(--negative)]" : "fill-[var(--muted)]")}>
                {words}
              </text>
              <HexMark cx={cx} cy={cy} state={d.state} />
              <Target
                x={cx - 6}
                y={cy - 6}
                w={12}
                h={12}
                label={`Deadline: ${words}`}
                onShow={() => show(cx, cy - 10, `Deadline: ${words}`)}
                onHide={hide}
                onActivate={onSelectDeadline ? () => onSelectDeadline(d) : undefined}
              />
            </g>
          );
        })}

        {clampedNow != null ? (
          <g aria-hidden="true">
            <line
              x1={Math.round(x(clampedNow)) + 0.5}
              x2={Math.round(x(clampedNow)) + 0.5}
              y1={H.top - 4}
              y2={H.gridBottom}
              stroke="var(--accent)"
              className="[stroke-width:1] dark:[stroke-width:1.5]"
            />
            <circle cx={Math.round(x(clampedNow)) + 0.5} cy={H.top - 4} r={3} fill="var(--accent)" />
            <text
              x={x(clampedNow) + (x(clampedNow) > width - 60 ? -8 : 8)}
              y={H.nowLabel}
              textAnchor={x(clampedNow) > width - 60 ? "end" : "start"}
              className="fill-[var(--accent)] text-xs font-medium tabular"
            >
              {clockOfMinutes(now as number)}
            </text>
          </g>
        ) : null}
      </svg>
    );
  }

  if (width > 0 && vertical) {
    const pad = 16;
    const pph = verticalPxPerHour;
    const y = (m: number) => pad + ((m - axisStart) / 60) * pph;
    const axisBottom = y(axisEnd);
    const deadlineRows = deadlines.length * 24;
    const height = axisBottom + 16 + deadlineRows;
    const tickX = 34;
    // Gridlines and the now-line start here, clear of the right-aligned tick labels
    const gridX = tickX + 8;
    const bondX = 52;
    const textX = 66;
    const hours: number[] = [];
    for (let m = axisStart; m <= axisEnd; m += 60) hours.push(m);

    chart = (
      <svg width={width} height={height} role="img" aria-labelledby={listId} className="block overflow-visible">
        {hours.map((m, i) => (
          <g key={m}>
            <line x1={gridX} x2={width} y1={Math.round(y(m)) + 0.5} y2={Math.round(y(m)) + 0.5} stroke="var(--rule)" />
            {i % 2 === 0 ? (
              <text x={tickX} y={y(m) + 4} textAnchor="end" className="fill-[var(--muted)] text-xs tabular">
                {clockOfMinutes(m)}
              </text>
            ) : null}
          </g>
        ))}
        {sorted.map((c) => {
          const elapsed = now != null && c.end <= now;
          const colour = elapsed ? "var(--chart-3)" : "var(--chart-1)";
          const y1 = Math.round(y(c.start));
          const y2 = Math.round(y(c.end));
          return (
            <g key={c.id}>
              <BondMark kind={c.kind} a={y1} b={y2} at={bondX} colour={colour} vertical />
              <text x={textX} y={y1 + 13} className={cn("text-sm font-medium", elapsed ? "fill-[var(--muted)]" : "fill-[var(--text)]")}>
                {c.label}
              </text>
              <text x={textX} y={y1 + 29} className="fill-[var(--muted)] text-xs tabular">
                {clockOfMinutes(c.start)} to {clockOfMinutes(c.end)}
                {c.room ? `, ${c.room}` : ""}
              </text>
              <Target
                x={bondX - 10}
                y={y1}
                w={width - bondX}
                h={y2 - y1}
                label={describeClass(c)}
                onShow={() => show(width / 2, y1, describeClass(c))}
                onHide={hide}
                onActivate={onSelectClass ? () => onSelectClass(c) : undefined}
              />
            </g>
          );
        })}
        {deadlines.map((d, i) => {
          const cy = axisBottom + 20 + i * 24;
          const words = `${d.label}${d.state === "overdue" ? ", overdue" : d.state === "done" ? ", done" : ""}`;
          return (
            <g key={d.id}>
              <HexMark cx={bondX} cy={cy} state={d.state} />
              <text x={textX} y={cy + 4} className={cn("text-xs", d.state === "overdue" ? "fill-[var(--negative)]" : "fill-[var(--muted)]")}>
                {words}
              </text>
              <Target
                x={bondX - 6}
                y={cy - 6}
                w={width - bondX}
                h={12}
                label={`Deadline: ${words}`}
                onShow={() => show(width / 2, cy - 8, `Deadline: ${words}`)}
                onHide={hide}
                onActivate={onSelectDeadline ? () => onSelectDeadline(d) : undefined}
              />
            </g>
          );
        })}
        {clampedNow != null ? (
          <g aria-hidden="true">
            <line x1={gridX} x2={width} y1={Math.round(y(clampedNow)) + 0.5} y2={Math.round(y(clampedNow)) + 0.5} stroke="var(--accent)" className="[stroke-width:1] dark:[stroke-width:1.5]" />
            <circle cx={gridX + 3} cy={Math.round(y(clampedNow)) + 0.5} r={3} fill="var(--accent)" />
            <text x={width} y={y(clampedNow) - 6} textAnchor="end" className="fill-[var(--accent)] text-xs font-medium tabular">
              {clockOfMinutes(now as number)}
            </text>
          </g>
        ) : null}
      </svg>
    );
  }

  return (
    <div className={cn("relative min-w-0", className)}>
      <div ref={ref} className="relative min-w-0">
        {chart}
        <Tip tip={tip} width={width} />
      </div>
      {srList}
      {legend ? <BondLegend kinds={kinds} deadline={deadlines.length > 0} className="mt-3" /> : null}
    </div>
  );
}

/* ═══ The week: one 63px row per day ═════════════════════════════════════════ */

export interface BondWeekDay {
  key: string;
  /** "Monday" */
  label: string;
  /** "2 Dec", shown for today */
  date?: string;
  isToday?: boolean;
  isWeekend?: boolean;
  classes: BondClass[];
}

interface BondWeekProps {
  days: BondWeekDay[];
  now?: number | null;
  startHour?: number;
  endHour?: number;
  onSelectClass?: (c: BondClass, day: BondWeekDay) => void;
  /** Drag (or click) across empty time: start and end snapped to the half hour */
  onCreate?: (day: BondWeekDay, start: number, end: number) => void;
  className?: string;
}

/** Groups overlapping classes and gives each a lane, so a clash splits the row in two. */
function lanesFor(classes: BondClass[]) {
  const sorted = [...classes].sort((a, b) => a.start - b.start);
  const lane = new Map<string, number>();
  const clashing = new Set<string>();
  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = 0; j < i; j += 1) {
      if (sorted[j].end > sorted[i].start && sorted[j].start < sorted[i].end) {
        clashing.add(sorted[i].id);
        clashing.add(sorted[j].id);
        lane.set(sorted[i].id, (lane.get(sorted[j].id) ?? 0) === 0 ? 1 : 0);
      }
    }
    if (!lane.has(sorted[i].id)) lane.set(sorted[i].id, 0);
  }
  return { lane, clashing };
}

const ROW = 63;
const DAY_COL = 120;
const SNAP = 30;

function WeekRow({
  day,
  width,
  axisStart,
  axisEnd,
  now,
  onSelectClass,
  onCreate,
  show,
  hide,
}: {
  day: BondWeekDay;
  width: number;
  axisStart: number;
  axisEnd: number;
  now: number | null;
  onSelectClass?: (c: BondClass, day: BondWeekDay) => void;
  onCreate?: (day: BondWeekDay, start: number, end: number) => void;
  show: (x: number, y: number, text: string) => void;
  hide: () => void;
}) {
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const pad = 8;
  const span = axisEnd - axisStart;
  const x = (m: number) => pad + ((m - axisStart) / span) * (width - pad * 2);
  const toMinutes = (clientX: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return axisStart;
    const m = axisStart + ((clientX - rect.left - pad) / (width - pad * 2)) * span;
    return Math.min(Math.max(Math.round(m / SNAP) * SNAP, axisStart), axisEnd);
  };
  const { lane, clashing } = lanesFor(day.classes);
  const hours: number[] = [];
  for (let m = axisStart; m <= axisEnd; m += 60) hours.push(m);
  const showNow = day.isToday && now != null && now >= axisStart && now <= axisEnd;

  return (
    <svg
      ref={svgRef}
      width={width}
      height={ROW}
      className={cn("block touch-none", onCreate && "cursor-cell")}
      onPointerDown={(event) => {
        if (!onCreate || event.target !== event.currentTarget) return;
        const m = toMinutes(event.clientX);
        setDrag({ from: m, to: m });
        (event.currentTarget as SVGSVGElement).setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!drag) return;
        setDrag({ ...drag, to: toMinutes(event.clientX) });
      }}
      onPointerUp={() => {
        if (!drag || !onCreate) return;
        const start = Math.min(drag.from, drag.to);
        const end = Math.max(drag.from, drag.to);
        setDrag(null);
        onCreate(day, start, end > start ? end : Math.min(start + 60, axisEnd));
      }}
      onPointerCancel={() => setDrag(null)}
    >
      {hours.map((m) => (
        <line key={m} x1={Math.round(x(m)) + 0.5} x2={Math.round(x(m)) + 0.5} y1={0} y2={ROW} stroke="var(--rule)" className="pointer-events-none" />
      ))}
      {drag && drag.to !== drag.from ? (
        <rect
          x={x(Math.min(drag.from, drag.to))}
          y={10}
          width={Math.abs(x(drag.to) - x(drag.from))}
          height={ROW - 20}
          rx={6}
          fill="none"
          stroke="var(--control-strong)"
          strokeDasharray="4 3"
          className="pointer-events-none"
        />
      ) : null}
      {day.classes.map((c) => {
        const half = clashing.has(c.id);
        const l = lane.get(c.id) ?? 0;
        const bondY = half ? (l === 0 ? 24 : 50) : 40;
        const labelY = half ? bondY - 7 : 26;
        const elapsed = day.isToday && now != null && c.end <= now;
        const colour = elapsed ? "var(--chart-3)" : "var(--chart-1)";
        const x1 = Math.round(x(c.start));
        const x2 = Math.round(x(c.end));
        const fits = x2 - x1 > c.label.length * 6.2;
        return (
          <g key={c.id}>
            {!half || fits ? (
              <text x={x1} y={labelY} className={cn("pointer-events-none text-xs font-medium", elapsed ? "fill-[var(--muted)]" : "fill-[var(--text)]")}>
                {fits ? c.label : c.label.split(" ")[0]}
              </text>
            ) : null}
            <g className="pointer-events-none">
              <BondMark kind={c.kind} a={x1} b={x2} at={bondY} colour={colour} />
            </g>
            {half ? <line x1={x1} x2={x2} y1={bondY + 7} y2={bondY + 7} stroke="var(--negative)" strokeWidth={2} className="pointer-events-none" /> : null}
            <Target
              x={x1}
              y={bondY - (half ? 11 : 22)}
              w={x2 - x1}
              h={half ? 22 : 44}
              label={`${describeClass(c)}${half ? ". Clash" : ""}`}
              onShow={() => show((x1 + x2) / 2, bondY - 8, `${describeClass(c)}${half ? ". Clash" : ""}`)}
              onHide={hide}
              onActivate={onSelectClass ? () => onSelectClass(c, day) : undefined}
            />
          </g>
        );
      })}
      {showNow ? (
        <line
          x1={Math.round(x(now as number)) + 0.5}
          x2={Math.round(x(now as number)) + 0.5}
          y1={0}
          y2={ROW}
          stroke="var(--accent)"
          className="pointer-events-none [stroke-width:1] dark:[stroke-width:1.5]"
        />
      ) : null}
    </svg>
  );
}

export function BondWeek({ days, now = null, startHour = 8, endHour = 19, onSelectClass, onCreate, className }: BondWeekProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useTip();
  const all = days.flatMap((d) => d.classes);
  const [axisStart, axisEnd] = axisRange(all, startHour, endHour);
  const todayIndex = Math.max(0, days.findIndex((d) => d.isToday));
  const [picked, setPicked] = useState<number | null>(null);
  const phone = width > 0 && width < 640;
  const trackWidth = Math.max(0, width - DAY_COL);
  const show = useCallback((x: number, y: number, text: string) => setTip({ x, y, text }), [setTip]);
  const hide = useCallback(() => setTip(null), [setTip]);
  const kinds = Array.from(new Set(all.map((c) => c.kind)));
  const hours: number[] = [];
  for (let m = axisStart; m <= axisEnd; m += 60) hours.push(m);
  const labelStep = hours.length > 8 ? 2 : 1;
  const tickX = (m: number) => 8 + ((m - axisStart) / (axisEnd - axisStart)) * (trackWidth - 16);
  const selected = days[picked ?? todayIndex];

  if (phone && selected) {
    return (
      <div ref={ref} className={cn("min-w-0", className)}>
        <div role="tablist" aria-label="Day" className="scrollbar-hide -mx-1 mb-3 flex gap-1 overflow-x-auto px-1">
          {days.map((day, index) => (
            <button
              key={day.key}
              type="button"
              role="tab"
              aria-selected={index === (picked ?? todayIndex)}
              onClick={() => setPicked(index)}
              className="chip"
            >
              {day.label.slice(0, 3)}
            </button>
          ))}
        </div>
        <BondDay
          classes={selected.classes}
          now={selected.isToday ? now : null}
          startHour={startHour}
          endHour={endHour}
          dayLabel={selected.label}
          onSelectClass={onSelectClass ? (c) => onSelectClass(c, selected) : undefined}
          verticalBelow={10_000}
        />
      </div>
    );
  }

  return (
    <div className={cn("min-w-0", className)}>
      <div ref={ref} className="relative min-w-0">
        {width > 0 ? (
          <>
            <div className="flex h-6 items-end" aria-hidden="true">
              <div style={{ width: DAY_COL }} />
              <svg width={trackWidth} height={24} className="block overflow-visible">
                {hours.map((m, i) =>
                  i % labelStep === 0 ? (
                    <text key={m} x={tickX(m)} y={16} textAnchor={i === 0 ? "start" : "middle"} className="fill-[var(--muted)] text-xs tabular">
                      {clockOfMinutes(m)}
                    </text>
                  ) : null,
                )}
              </svg>
            </div>
            <ol aria-label="Week">
              {days.map((day) => (
                <li key={day.key} className={cn("flex border-t border-[var(--rule)]", day.isWeekend && "bg-[var(--surface)]")} style={{ height: ROW }}>
                  <div className="flex shrink-0 flex-col justify-center pl-4 pr-2" style={{ width: DAY_COL }}>
                    <span className={cn("text-sm font-medium", day.isToday ? "text-[var(--text)]" : "text-[var(--text)]")}>
                      {day.label}
                      {day.isToday && day.date ? <span className="sr-only">, today</span> : null}
                    </span>
                    <span className={cn("text-xs tabular", day.isToday ? "font-medium text-[var(--accent)]" : "text-[var(--muted)]")}>
                      {day.isToday ? `Today, ${day.date ?? ""}`.replace(/, $/, "") : `${day.classes.length} ${day.classes.length === 1 ? "class" : "classes"}`}
                    </span>
                  </div>
                  <WeekRow
                    day={day}
                    width={trackWidth}
                    axisStart={axisStart}
                    axisEnd={axisEnd}
                    now={now}
                    onSelectClass={onSelectClass}
                    onCreate={onCreate}
                    show={(x, y, text) => {
                      const rowTop = 24 + days.indexOf(day) * ROW;
                      show(DAY_COL + x, rowTop + y, text);
                    }}
                    hide={hide}
                  />
                </li>
              ))}
            </ol>
          </>
        ) : (
          <div style={{ height: 24 + ROW * days.length }} />
        )}
        <Tip tip={tip} width={width} />
      </div>
      <BondLegend kinds={kinds} className="mt-3 px-4" />
    </div>
  );
}
