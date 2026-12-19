import Link from "next/link";
import { LogoMark, Wordmark } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

/** The name on the left, the light and dark switch on the right. The two actions live in the page. */
export function LandingHeader() {
  return (
    <header className="lp-header">
      <Link href="/" aria-label="ChemSAGE home" className="lp-logo">
        <LogoMark size={26} />
        <Wordmark />
      </Link>
      <ThemeToggle className="-mr-2" />
    </header>
  );
}
