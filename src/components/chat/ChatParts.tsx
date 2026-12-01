"use client";

import { useEffect, useRef } from "react";
import { ImagePlus, SendHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** "Today", "Yesterday", or "Tuesday, 3 Nov" for a message timestamp. */
export function dayLabel(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
}

export function clockTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/**
 * Bubble corners as messaging apps draw them: a run of messages from one
 * person reads as a stack, with tucked corners on the sender's side where
 * bubbles meet and at the bottom of the run.
 */
export function bubbleShape(mine: boolean, first: boolean, last: boolean) {
  return cn(
    "rounded-[1.25rem]",
    mine ? !first && "rounded-tr-[6px]" : !first && "rounded-tl-[6px]",
    mine ? !last && "rounded-br-[6px]" : !last && "rounded-bl-[6px]",
    mine ? last && "rounded-br-[4px]" : last && "rounded-bl-[4px]",
  );
}

/** Centred date chip, as in WhatsApp and Telegram. */
export function DaySeparator({ label }: { label: string }) {
  return (
    <div className="sticky top-2 z-10 my-5 flex justify-center" role="separator" aria-label={label}>
      <span className="rounded-full bg-[var(--bg-sheet)] px-3.5 py-1 text-xs font-medium text-[var(--fg-muted)] shadow-[var(--elev-md)]">{label}</span>
    </div>
  );
}

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void | Promise<void>;
  placeholder?: string;
  sending?: boolean;
  /** When set, a banner shows that an existing message is being edited */
  editing?: boolean;
  onCancelEdit?: () => void;
  /** Called with a picked image; omit to hide the attach button */
  onAttach?: (file: File) => void;
}

/** Pill-shaped message box with a round send button. Enter sends, Shift+Enter adds a line. */
export function ChatComposer({ value, onChange, onSubmit, placeholder = "Message", sending, editing, onCancelEdit, onAttach }: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 144)}px`;
  }, [value]);

  useEffect(() => {
    if (editing) textareaRef.current?.focus();
  }, [editing]);

  const canSend = value.trim().length > 0 && !sending;

  return (
    <footer className="shrink-0 bg-[var(--bg-sheet)] px-3 pb-3 pt-2 sm:px-4">
      {editing ? (
        <div className="mb-2 flex items-center justify-between rounded-[16px] bg-[var(--bg-subtle)] px-4 py-2 text-sm">
          <span className="font-medium">Editing message</span>
          <button type="button" onClick={onCancelEdit} aria-label="Cancel editing" className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--nav-hover)]">
            <X size={15} />
          </button>
        </div>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (canSend) void onSubmit();
        }}
        className="flex items-end gap-2"
      >
        <div className="flex min-w-0 flex-1 items-end rounded-[1.5rem] bg-[var(--search-bg)] pl-1.5 pr-4 focus-within:ring-2 focus-within:ring-[var(--fg-default)]">
          {onAttach ? (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onAttach(file);
                  event.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Send a photo"
                title="Send a photo"
                className="mb-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--fg-muted)] transition-colors hover:bg-[var(--nav-hover)] hover:text-[var(--fg-default)]"
              >
                <ImagePlus size={20} />
              </button>
            </>
          ) : (
            <span className="w-3" />
          )}

          <textarea
            ref={textareaRef}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (canSend) void onSubmit();
              }
              if (event.key === "Escape" && editing) onCancelEdit?.();
            }}
            placeholder={placeholder}
            aria-label={placeholder}
            title="Enter sends, Shift + Enter adds a line. Write maths as $x^2$."
            rows={1}
            className="scrollbar-hide min-h-12 w-full resize-none bg-transparent py-3 pl-1 text-[0.9375rem] leading-6 text-[var(--fg-default)] outline-none placeholder:text-[var(--fg-muted)]"
          />
        </div>

        <button
          type="submit"
          disabled={!canSend}
          aria-label={editing ? "Save edit" : "Send message"}
          className={cn(
            "flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-[background-color,transform] active:scale-95",
            canSend ? "bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]" : "bg-[var(--search-bg)] text-[var(--fg-faint)]",
          )}
        >
          <SendHorizontal size={20} />
        </button>
      </form>
    </footer>
  );
}
