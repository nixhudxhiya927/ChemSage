import { Compass } from "lucide-react";
import { navItems } from "@/components/navItems";
import { ButtonLink } from "@/components/ui/Button";
import Link from "next/link";

/** Catch-all for unknown workspace URLs: a not-found page that points back to real modules. */
export default async function Page({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const path = `/${slug.join("/")}`;

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center text-center">
      <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-raised)] text-[var(--fg-faint)]">
        <Compass size={22} />
      </div>
      <p className="text-overline mb-2 text-[var(--fg-faint)]">Page not found</p>
      <h1 className="text-h1">Nothing is filed here</h1>
      <p className="text-body mt-3">
        There is no page at <span className="text-mono break-all text-[var(--fg-default)]">{path}</span>. It may have moved, or the link may be mistyped.
      </p>
      <ButtonLink href="/dashboard" size="lg" className="mt-7">
        Back to dashboard
      </ButtonLink>
      <nav aria-label="Modules" className="mt-8 flex flex-wrap justify-center gap-2 border-t border-[var(--border-default)] pt-6">
        {navItems.filter((item) => item.key !== "dashboard").map((item) => (
          <Link
            key={item.key}
            href={item.href}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg-default)]"
          >
            <item.icon size={13} style={{ color: item.color }} />
            {item.name}
          </Link>
        ))}
      </nav>
    </div>
  );
}
