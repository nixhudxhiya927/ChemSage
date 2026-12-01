"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import DirectChatsSidebar from "./DirectChatsSidebar";
import { cn } from "@/lib/utils";

export default function HubLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // On a phone there is room for one pane: the list at /hub, the conversation everywhere else.
  const isIndex = pathname === "/hub";

  return (
    <div className="h-shell w-full">
      <div className="flex h-full w-full overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-raised)] shadow-[var(--elev-sm)]">
        <DirectChatsSidebar className={isIndex ? "flex" : "hidden md:flex"} />
        <div className={cn("min-w-0 flex-1 flex-col", isIndex ? "hidden md:flex" : "flex")}>{children}</div>
      </div>
    </div>
  );
}
