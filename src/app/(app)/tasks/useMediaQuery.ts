"use client";

import { useCallback, useSyncExternalStore } from "react";

/** A media query as live state. The server (and the first hydrating render) reads false. */
export function useMediaQuery(query: string) {
  // A stable subscribe, so the store does not unsubscribe and resubscribe on every render
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Phones: the Tailwind `max-sm` range (under 640px). */
export const PHONE_QUERY = "(max-width: 639.98px)";
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
