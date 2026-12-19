"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

/* ═══ Layers ═════════════════════════════════════════════════════════════════
 * Everything that floats over the page (dialogs, panels, the file viewer, menus, pickers)
 * goes through here, so nothing can be hidden behind the top bar or clipped by a scrolling
 * list:
 *
 *   <Portal>        renders into <body>, or into the open dialog its anchor sits in, so a menu
 *                   inside a dialog stays part of that dialog for focus and screen readers.
 *   useLayer()      a stack of open layers: Escape closes only the top one, so a menu inside
 *                   a dialog closes before the dialog does.
 *   useAnchored()   places a floating panel under its trigger (or above it, when there is no
 *                   room below), keeps it on screen, and follows scrolling and resizing.
 *
 * Stacking order (z-index): drawer 60, details panel 65, dialog 70, file viewer and search 80,
 * compare view 85, menus 100, notifications 9999, toasts above all.
 */

const noop = () => () => {};

/** True once the page has hydrated, so portals never render on the server. */
function useMounted() {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

export function Portal({ children, container }: { children: React.ReactNode; container?: Element | null }) {
  const mounted = useMounted();
  if (!mounted) return null;
  return createPortal(children, container ?? document.body);
}

/** The element a floating panel should live in: the dialog around `anchor`, or <body>. */
export function layerRoot(anchor: Element | null): Element {
  return anchor?.closest("[data-layer]") ?? document.body;
}

type Entry = { close: () => void };
const stack: Entry[] = [];

function onKeyDown(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.isComposing || !stack.length) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  stack[stack.length - 1].close();
}

function push(entry: Entry) {
  stack.push(entry);
  if (stack.length === 1) window.addEventListener("keydown", onKeyDown, true);
  return () => {
    const index = stack.indexOf(entry);
    if (index >= 0) stack.splice(index, 1);
    if (!stack.length) window.removeEventListener("keydown", onKeyDown, true);
  };
}

/** While `active`, Escape calls `close` (and nothing underneath it). */
export function useLayer(active: boolean, close: () => void) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!active) return;
    return push({ close: () => closeRef.current() });
  }, [active]);
}

/** Locks page scrolling while a full-screen layer is open; nested locks are counted. */
let locks = 0;
let saved = "";
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    if (locks === 0) {
      saved = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    locks += 1;
    return () => {
      locks -= 1;
      if (locks === 0) document.body.style.overflow = saved;
    };
  }, [active]);
}

const MARGIN = 8;

/**
 * Positions `panel` (position: fixed) against `anchor` while `open`. Writes styles straight to
 * the element, so following a scroll never re-renders React.
 */
export function useAnchored(
  open: boolean,
  anchorRef: React.RefObject<HTMLElement | null>,
  panelRef: React.RefObject<HTMLElement | null>,
  { align = "start", gap = 6, matchWidth = false, maxHeight = 440 }: { align?: "start" | "end"; gap?: number; matchWidth?: boolean; maxHeight?: number } = {},
) {
  useLayoutEffect(() => {
    if (!open) return;
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    let frame = 0;

    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = window.innerHeight;
      if (matchWidth) panel.style.width = `${Math.round(rect.width)}px`;
      panel.style.maxHeight = "";
      const natural = Math.min(panel.scrollHeight, maxHeight);
      const below = viewportHeight - rect.bottom - gap - MARGIN;
      const above = rect.top - gap - MARGIN;
      const up = natural > below && above > below;
      const room = Math.max(96, Math.min(maxHeight, up ? above : below));
      panel.style.maxHeight = `${room}px`;
      const height = Math.min(panel.offsetHeight, room);
      const width = panel.offsetWidth;
      let left = align === "end" ? rect.right - width : rect.left;
      left = Math.max(MARGIN, Math.min(left, viewportWidth - width - MARGIN));
      const top = up ? Math.max(MARGIN, rect.top - gap - height) : rect.bottom + gap;
      panel.style.left = `${Math.round(left)}px`;
      panel.style.top = `${Math.round(top)}px`;
      panel.style.transformOrigin = `${align === "end" ? "right" : "left"} ${up ? "bottom" : "top"}`;
      panel.dataset.side = up ? "top" : "bottom";
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };

    place();
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    const observer = new ResizeObserver(schedule);
    observer.observe(panel);
    observer.observe(anchor);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      observer.disconnect();
    };
  }, [open, anchorRef, panelRef, align, gap, matchWidth, maxHeight]);
}

/** Closes on a press outside every element in `refs`. */
export function useOutsidePress(active: boolean, refs: Array<React.RefObject<HTMLElement | null>>, onOutside: () => void) {
  const handler = useRef(onOutside);
  useEffect(() => {
    handler.current = onOutside;
  });
  const refsRef = useRef(refs);
  useEffect(() => {
    refsRef.current = refs;
  });
  useEffect(() => {
    if (!active) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (refsRef.current.some((ref) => ref.current?.contains(target))) return;
      handler.current();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [active]);
}
