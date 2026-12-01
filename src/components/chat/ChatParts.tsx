"use client";

import { useEffect, useRef } from "react";
import { ImagePlus, Send, X } from "lucide-react";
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
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function DaySeparator({ label }: { label: string }) {
  return (
    <div className="my-4 flex items-center gap-3" role="separator" aria-label={label}>
      <span className="h-px flex-1 bg-[var(--border-default)]" />
      <span className="text-overline text-[0.625rem] text-[var(--fg-faint)]">{label}</span>
      <span className="h-px flex-1 bg-[var(--border-default)]" />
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

/** Message box: Enter sends, Shift+Enter adds a line, and it grows with its content. */
export function ChatComposer({ value, onChange, onSubmit, placeholder = "Write a message", sending, editing, onCancelEdit, onAttach }: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 140)}px`;
  }, [value]);

  useEffect(() => {
    if (editing) textareaRef.current?.focus();
  }, [editing]);

  const canSend = value.trim().length > 0 && !sending;

  return (
    <footer className="shrink-0 border-t border-[var(--border-default)] bg-[var(--bg-raised)] p-3">
      {editing ? (
        <div className="mb-2 flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--info-border)] bg-[var(--info-muted)] px-3 py-1.5 text-xs font-medium text-[var(--info)]">
          <span>Editing your message</span>
          <button type="button" onClick={onCancelEdit} className="inline-flex items-center gap-1 font-semibold hover:underline">
            <X size={12} /> Cancel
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
              aria-label="Send an image"
              title="Send an image"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]"
            >
              <ImagePlus size={19} />
            </button>
          </>
        ) : null}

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
          rows={1}
          className="scrollbar-hide min-h-10 w-full resize-none rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-base)] px-3.5 py-2 text-sm leading-6 text-[var(--fg-default)] outline-none transition-colors placeholder:text-[var(--fg-faint)] focus:border-[var(--accent)]"
        />

        <button
          type="submit"
          disabled={!canSend}
          aria-label={editing ? "Save edit" : "Send message"}
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] transition-colors",
            canSend ? "bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]" : "bg-[var(--bg-subtle)] text-[var(--fg-faint)]",
          )}
        >
          <Send size={17} />
        </button>
      </form>
      <p className="mt-1.5 hidden px-1 text-[0.6875rem] text-[var(--fg-faint)] sm:block">
        Enter to send · Shift + Enter for a new line · <span className="text-mono">$x^2$</span> for maths
      </p>
    </footer>
  );
}
