import { Hash, MessageSquare, Sigma, Users } from "lucide-react";

const TIPS = [
  { icon: Users, text: "Open the People tab to start a conversation with any classmate." },
  { icon: Hash, text: "Global Hub is the department-wide channel. Everyone can read it." },
  { icon: Sigma, text: "Wrap maths in $…$ and it renders as LaTeX." },
];

export default function HubDirectoryPage() {
  return (
    <div className="flex h-full flex-1 flex-col items-center justify-center bg-[var(--bg-inset)] p-8">
      <div className="w-full max-w-sm text-center">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--mod-hub)]/12 text-[var(--mod-hub)]">
          <MessageSquare size={22} />
        </div>
        <h2 className="text-h1">Pick a conversation</h2>
        <p className="text-body mt-2">Choose a chat on the left, or start a new one.</p>

        <ul className="mt-7 space-y-3 border-t border-[var(--border-default)] pt-6 text-left">
          {TIPS.map((tip) => (
            <li key={tip.text} className="flex items-start gap-3 text-[0.8125rem] leading-snug text-[var(--fg-muted)]">
              <tip.icon size={16} className="mt-0.5 shrink-0 text-[var(--mod-hub)]" />
              {tip.text}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
