"use client";

import { Check, Copy, Mail, MessageCircle, Phone } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/* ═══ Contact helpers, shared by People and Profile ═════════════════════════ */

/** Digits only, with India's code added to a 10-digit number: "98400 12345" → "919840012345". */
function phoneDigits(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

export const telHref = (phone: string) => `tel:+${phoneDigits(phone)}`;
export const whatsappHref = (phone: string) => `https://wa.me/${phoneDigits(phone)}`;
export const mailHref = (email: string) => `mailto:${email}`;

/** "+91 98400 12345" for an Indian mobile number, else the number as stored. */
export function formatPhone(phone: string) {
  const digits = phoneDigits(phone);
  if (digits.length === 12 && digits.startsWith("91")) return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  return phone.trim();
}

async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`Copied ${what}.`);
    return true;
  } catch {
    toast.error(`Couldn't copy the ${what}.`);
    return false;
  }
}

/** A 44px round button that copies a value and ticks for a moment. */
export function CopyButton({ value, what, className }: { value: string; what: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copy ${what}`}
      title={`Copy ${what}`}
      onClick={async (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (await copyText(value, what)) {
          setDone(true);
          window.setTimeout(() => setDone(false), 1400);
        }
      }}
      className={cn(
        "pressable inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-4 border-transparent bg-clip-padding text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]",
        className,
      )}
    >
      {done ? <Check size={16} strokeWidth={2} className="text-[var(--positive)]" aria-hidden="true" /> : <Copy size={15} strokeWidth={1.7} aria-hidden="true" />}
    </button>
  );
}

/** A small rounded action: icon and label, opening mail, the dialler or WhatsApp. */
export function ContactAction({
  href,
  icon: Icon,
  label,
  external,
}: {
  href: string;
  icon: typeof Mail;
  label: string;
  external?: boolean;
}) {
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      onClick={(event) => event.stopPropagation()}
      className="pressable inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border-[5px] border-transparent bg-[var(--button)] bg-clip-padding px-3 text-sm font-semibold text-[var(--text)] hover:bg-[var(--button-hover)]"
    >
      <Icon size={15} strokeWidth={1.8} aria-hidden="true" className="text-[var(--accent)]" />
      {label}
    </a>
  );
}

export { Mail as MailIcon, Phone as PhoneIcon, MessageCircle as WhatsAppIcon };
