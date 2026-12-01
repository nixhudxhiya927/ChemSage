"use client";

import { useEffect, useRef } from "react";

const EVENT = "chemsage:new";

/**
 * Lets the sidebar's "New" menu open a page's create form.
 *
 * Arriving from another page, the menu links to `?new=1`; the flag is read
 * once and removed from the URL. When the person is already on the page, the
 * menu fires an event instead, because a same-page link doesn't remount it.
 */
export function useNewIntent(run: () => void) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("new")) {
      params.delete("new");
      const query = params.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
      latest.current();
    }

    const onEvent = (event: Event) => {
      const target = (event as CustomEvent<string>).detail;
      if (target === window.location.pathname) latest.current();
    };
    window.addEventListener(EVENT, onEvent);
    return () => window.removeEventListener(EVENT, onEvent);
  }, []);
}

/** Opens a page's create form, navigating there first if needed. */
export function requestNew(href: string, navigate: (url: string) => void) {
  if (window.location.pathname === href) {
    window.dispatchEvent(new CustomEvent(EVENT, { detail: href }));
  } else {
    navigate(`${href}?new=1`);
  }
}
