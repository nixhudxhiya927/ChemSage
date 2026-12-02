import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Page not found" };

/** Catch-all for unknown workspace URLs: one h1, one plain sentence, the way back. */
export default async function Page({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const path = `/${slug.join("/")}`;

  return (
    <section className="max-w-[400px] py-12">
      <h1 className="text-h1">Page not found</h1>
      <p className="text-body mt-2">
        There is no page at <span className="break-all text-[var(--text)]">{path}</span>. The link may be mistyped, or the page has moved.
      </p>
      <ButtonLink href="/dashboard" variant="secondary" className="mt-6">
        Back to dashboard
      </ButtonLink>
    </section>
  );
}
