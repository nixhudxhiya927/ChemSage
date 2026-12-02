"use client";

import { useEffect, useRef } from "react";
import { Paperclip, SendHorizontal, X } from "lucide-react";
import { clockTime as clock24, cn, shortDate, weekdayName } from "@/lib/utils";

/** A date chip's words: "Today", "Yesterday", a weekday within the last week, then "27 Nov". */
export function dayLabel(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  const days = Math.round((today.getTime() - day.getTime()) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days > 1 && days < 7) return weekdayName(date);
  return shortDate(date);
}

/** A message's time, 24-hour without a leading zero: "9:52", "14:00". */
export function clockTime(iso: string) {
  return clock24(iso);
}

/**
 * Bubble corners as messaging apps draw them: radius 22 all round, and a run of messages from
 * one person reads as a stack, with tucked 8px corners on the sender's side where bubbles meet.
 */
export function bubbleShape(mine: boolean, first: boolean, last: boolean) {
  return cn(
    "rounded-[var(--radius-card)]",
    mine ? !first && "rounded-tr-[var(--radius-sm)]" : !first && "rounded-tl-[var(--radius-sm)]",
    mine ? !last && "rounded-br-[var(--radius-sm)]" : !last && "rounded-bl-[var(--radius-sm)]",
  );
}

/** Centred date chip that sticks under the header while its day scrolls past. */
export function DaySeparator({ label }: { label: string }) {
  return (
    <div className="sticky top-2 z-10 my-4 flex justify-center" role="separator" aria-label={label}>
      <span className="rounded-full border border-[var(--border)] bg-[var(--ground)] px-3 py-1 text-xs text-[var(--muted)]">{label}</span>
    </div>
  );
}

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void | Promise<void>;
  placeholder?: string;
  sending?: boolean;
  /** When set, a bar shows that an existing message is being edited */
  editing?: boolean;
  onCancelEdit?: () => void;
  /** Called with a picked image; omit to hide the attach button */
  onAttach?: (file: File) => void;
  /** Red words above the field, such as a rejected attachment */
  error?: React.ReactNode;
  /** The whole composer is unavailable (the conversation is still loading) */
  disabled?: boolean;
  /** Lets the page focus the field, e.g. from an empty thread's "Write a message" */
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
}

const roundControl =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-4 border-transparent bg-clip-padding transition-[background-color,color,transform,opacity] duration-[var(--t-ui)] ease-[var(--ease-out)] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-50";

/**
 * A 48px pill on the hover grey with Attach on the left and Send on the right.
 * Enter sends, Shift+Enter adds a line, and Send stays disabled while the field is empty.
 */
export function ChatComposer({
  value,
  onChange,
  onSubmit,
  placeholder = "Message",
  sending,
  editing,
  onCancelEdit,
  onAttach,
  error,
  disabled,
  inputRef,
}: ChatComposerProps) {
  const ownRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = inputRef ?? ownRef;
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = "auto";
    // Grows to five lines, then scrolls
    node.style.height = `${Math.min(node.scrollHeight, 124)}px`;
  }, [value, textareaRef]);

  useEffect(() => {
    if (editing) textareaRef.current?.focus();
  }, [editing, textareaRef]);

  const canSend = value.trim().length > 0 && !sending && !disabled;

  return (
    <footer className="shrink-0 bg-[var(--ground)] px-3 pb-3 pt-2 sm:px-4 sm:pb-4">
      <div className="mx-auto w-full max-w-[720px]">
        {editing ? (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-[var(--radius-inner)] bg-[var(--surface)] py-0.5 pl-4 pr-0.5 text-sm text-[var(--text)]">
            <span>Editing message</span>
            <button type="button" onClick={onCancelEdit} aria-label="Cancel editing" className={cn(roundControl, "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]")}>
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="mb-2 px-2 text-xs text-[var(--negative)]">
            {error}
          </p>
        ) : null}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (canSend) void onSubmit();
          }}
          className={cn(
            "flex min-h-12 items-end gap-0.5 rounded-[var(--radius-card)] bg-[var(--hover)] p-0.5 outline-offset-2 has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-[var(--text)]",
            disabled && "opacity-50",
          )}
        >
          {onAttach ? (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                tabIndex={-1}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onAttach(file);
                  event.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={disabled || sending}
                aria-label="Attach a photo"
                title="Attach a photo"
                className={cn(roundControl, "text-[var(--muted)] enabled:hover:bg-[var(--active)] enabled:hover:text-[var(--text)]")}
              >
                <Paperclip size={16} strokeWidth={1.5} />
              </button>
            </>
          ) : (
            <span className="w-3 shrink-0" aria-hidden="true" />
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
            disabled={disabled}
            placeholder={placeholder}
            aria-label={placeholder}
            title="Enter sends, Shift+Enter adds a line. Write maths as $x^2$."
            rows={1}
            className="scrollbar-hide min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-3 text-sm text-[var(--text)] placeholder:text-[var(--faint)] disabled:cursor-not-allowed"
            // The pill draws the focus ring around the whole composer; the global ring would box the field inside it
            style={{ outline: "none" }}
          />

          <button
            type="submit"
            disabled={!canSend}
            aria-label={editing ? "Save edit" : "Send message"}
            className={cn(roundControl, "text-[var(--text)] enabled:hover:bg-[var(--active)]")}
          >
            <SendHorizontal size={16} strokeWidth={1.5} />
          </button>
        </form>
      </div>
    </footer>
  );
}
