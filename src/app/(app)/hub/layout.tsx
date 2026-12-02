"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import DirectChatsSidebar from "./DirectChatsSidebar";
import { HubProvider } from "./HubContext";
import { cn } from "@/lib/utils";

/** Under this sheet width the hub shows one region at a time: the list, or the open chat. */
const COMPACT_BELOW = 640;

/**
 * Direct Chats, full-bleed in the sheet: a 384px list (320px on a tablet), a 1px hairline,
 * then the open conversation. The layout is a named container, so the panes respond to the
 * sheet's own width (which changes with the rail and the drawer), not the window's.
 */
export default function HubLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isIndex = pathname === "/hub";
  const rootRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);

  // Measured before paint, so a phone never shows the wide layout's heading levels for a frame
  useLayoutEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    setCompact(node.clientWidth < COMPACT_BELOW);
    if (!("ResizeObserver" in window)) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? node.clientWidth;
      setCompact(width < COMPACT_BELOW);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <HubProvider compact={compact}>
      <div ref={rootRef} className="@container/hub flex h-full w-full overflow-hidden">
        <DirectChatsSidebar threadOpen={!isIndex} />
        <div
          className={cn(
            "relative min-h-0 min-w-0 flex-1 flex-col @min-[640px]/hub:border-l @min-[640px]/hub:border-[var(--border)]",
            isIndex ? "hidden @min-[640px]/hub:flex" : "flex",
          )}
        >
          {children}
        </div>
      </div>
    </HubProvider>
  );
}
