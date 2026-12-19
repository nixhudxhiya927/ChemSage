"use client";

import { useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Portal, layerRoot, useAnchored, useLayer, useOutsidePress } from "@/components/ui/Layer";
import { cn } from "@/lib/utils";

/**
 * A popover anchored to its trigger: it floats above everything (never clipped by a list or a
 * dialog), opens upward when there is no room below, closes on an outside press, Esc and
 * selection, and returns focus to the trigger. Used for filter dropdowns and row "more" menus.
 */
export function Popover({
  trigger,
  children,
  align = "start",
  className,
  panelClassName,
  label,
}: {
  trigger: (props: { open: boolean; toggle: () => void; id: string }) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: "start" | "end";
  className?: string;
  panelClassName?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [root, setRoot] = useState<Element | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const toggle = () => {
    // Inside a dialog the menu lives in that dialog, so focus and screen readers stay with it
    if (!open) setRoot(layerRoot(wrapRef.current));
    setOpen((value) => !value);
  };

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) wrapRef.current?.querySelector<HTMLElement>("[data-popover-trigger]")?.focus();
  };

  useLayer(open, () => close(true));
  useOutsidePress(open, [wrapRef, panelRef], () => close(false));
  useAnchored(open, wrapRef, panelRef, { align });

  return (
    <div ref={wrapRef} className={cn("relative", className)}>
      {/* toggle and close read refs only when someone presses, never while rendering */}
      {/* eslint-disable-next-line react-hooks/refs */}
      {trigger({ open, toggle, id })}
      {open ? (
        <Portal container={root}>
          <div
            ref={panelRef}
            id={id}
            role="menu"
            aria-label={label}
            style={{ position: "fixed", top: 0, left: 0 }}
            className={cn(
              "z-[100] min-w-52 max-w-[min(20rem,calc(100vw-1rem))] animate-scale-in overflow-y-auto overscroll-contain rounded-[var(--radius-lg)] bg-[var(--overlay)] py-1.5 shadow-[var(--elev-lg)]",
              panelClassName,
            )}
          >
            {/* eslint-disable-next-line react-hooks/refs */}
            {children(() => close(true))}
          </div>
        </Portal>
      ) : null}
    </div>
  );
}

/** One row in a popover menu. */
export function MenuItem({
  children,
  onSelect,
  icon,
  selected,
  tone = "default",
  hint,
  disabled,
}: {
  children: React.ReactNode;
  onSelect: () => void;
  icon?: React.ReactNode;
  selected?: boolean;
  tone?: "default" | "danger";
  hint?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role={selected === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex min-h-10 w-full items-center gap-3 px-3.5 py-2 text-left text-sm transition-colors duration-[var(--t-press)] disabled:opacity-50",
        tone === "danger" ? "text-[var(--negative)] hover:bg-[var(--pill-negative-bg)]" : "text-[var(--text)] hover:bg-[var(--hover)]",
      )}
    >
      {icon ? <span className={cn("flex w-5 shrink-0 justify-center", tone === "danger" ? "" : "text-[var(--muted)]")}>{icon}</span> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint ? <span className="shrink-0 text-xs text-[var(--muted)]">{hint}</span> : null}
      {selected ? <Check size={16} className="shrink-0 text-[var(--accent)]" /> : selected === false ? <span className="w-4 shrink-0" /> : null}
    </button>
  );
}

export function MenuDivider() {
  return <div role="separator" className="my-1.5 h-px bg-[var(--rule)]" />;
}

function MenuLabel({ children }: { children: React.ReactNode }) {
  return <p className="px-3.5 pb-1 pt-2 text-xs font-medium text-[var(--muted)]">{children}</p>;
}

/**
 * A filter dropdown as a pill: grey while unset, accent-tinted and showing its value once
 * something is chosen, like Google Drive's filter chips.
 */
export function FilterChip<T extends string | number>({
  label,
  value,
  options,
  onChange,
  allLabel,
  className,
}: {
  label: string;
  value: T | null;
  options: Array<{ value: T; label: string; hint?: string; group?: string }>;
  onChange: (value: T | null) => void;
  allLabel?: string;
  className?: string;
}) {
  const current = options.find((option) => option.value === value);
  const active = value !== null && value !== undefined && current;

  return (
    <Popover
      className={className}
      label={label}
      trigger={({ open, toggle, id }) => (
        <button
          type="button"
          data-popover-trigger
          onClick={toggle}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          className={cn(
            "pressable inline-flex h-9 max-w-[16rem] items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] px-3 text-sm",
            active
              ? "bg-[var(--active)] font-medium text-[var(--active-ink)]"
              : "text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)] hover:bg-[var(--hover)]",
          )}
        >
          <span className="truncate">{active ? current.label : label}</span>
          <ChevronDown size={15} className={cn("shrink-0 transition-transform duration-[var(--t-ui)]", open && "rotate-180")} />
        </button>
      )}
    >
      {(close) => (
        <>
          <MenuItem
            selected={!active}
            onSelect={() => {
              onChange(null);
              close();
            }}
          >
            {allLabel ?? `Any ${label.toLowerCase()}`}
          </MenuItem>
          <MenuDivider />
          {options.map((option, index) => {
            const heading = option.group && option.group !== options[index - 1]?.group ? option.group : null;
            return (
              <div key={String(option.value)}>
                {heading ? <MenuLabel>{heading}</MenuLabel> : null}
                <MenuItem
                  selected={option.value === value}
                  hint={option.hint}
                  onSelect={() => {
                    onChange(option.value);
                    close();
                  }}
                >
                  {option.label}
                </MenuItem>
              </div>
            );
          })}
        </>
      )}
    </Popover>
  );
}
