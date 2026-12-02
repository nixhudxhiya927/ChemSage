/**
 * Loads tasteskill's charts.js (copied unchanged into ./charts.js) on the client and returns
 * window.Charts. The file draws SVG from data and reads its colours from the CSS tokens in
 * app-kit.css, so a chart follows the theme. It touches `window` when it runs, so it is only
 * ever imported from an effect, never during server rendering.
 */

type Format = (value: number) => string;

export interface BarListRow {
  label: string;
  value: number;
}

export interface ChartsApi {
  barList: (el: HTMLElement, rows: BarListRow[], options?: { format?: Format; colour?: string; thin?: boolean }) => void;
  fmt: {
    int: Format;
    dec: (digits: number) => Format;
    pct: (digits?: number) => Format;
    compact: Format;
    signed: (inner?: Format) => Format;
    clock: (minutes: number) => string;
  };
  // The other helpers (line, bars, diverging, ring, plan, bullet, timeline, matrix, timeStrip) are
  // available on the same object; add their signatures here when a screen starts to use one.
  [helper: string]: unknown;
}

declare global {
  interface Window {
    Charts?: ChartsApi;
  }
}

let loading: Promise<ChartsApi> | null = null;

export function loadCharts(): Promise<ChartsApi> {
  if (typeof window === "undefined") return Promise.reject(new Error("Charts only draw in the browser"));
  if (window.Charts) return Promise.resolve(window.Charts);
  loading ??= import("./charts.js").then(() => {
    if (!window.Charts) throw new Error("charts.js did not register window.Charts");
    return window.Charts;
  });
  return loading;
}
