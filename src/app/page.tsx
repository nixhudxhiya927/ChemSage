import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/env";
import { DitherRing } from "./_landing/DitherRing";
import { LandingHeader } from "./_landing/LandingHeader";
import "./_landing/landing.css";

/** Entrance delay for one element, in milliseconds */
const delay = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

export default function LandingPage() {
  const demo = !isSupabaseConfigured();

  return (
    <div className="lp">
      <LandingHeader />

      <main className="lp-main">
        <section aria-labelledby="hero-title" className="lp-hero">
          <h1 id="hero-title" className="lp-title lp-in">
            Past papers and notes, shared by students
            <span className="lp-stop" aria-hidden="true" />
          </h1>
          <p className="lp-lead lp-in" style={delay(90)}>
            Every quiz, mid-sem and end-sem paper from IIT Madras Chemistry, filed by course and semester, with the notes that go with them.
          </p>
          <div className="lp-actions lp-in" style={delay(180)}>
            <Link href="/signup" className="lp-btn lp-btn--solid">
              Sign up with smail
            </Link>
            <Link href="/login" className="lp-btn lp-btn--quiet">
              Log in
            </Link>
          </div>
          {demo ? (
            <p className="lp-demo lp-in" style={delay(240)}>
              Demo mode: log in with any roll number and password.
            </p>
          ) : null}
        </section>

        <figure className="lp-figure lp-in" style={delay(260)}>
          <DitherRing className="lp-art" />
        </figure>
      </main>

      <footer className="lp-foot">For students of the Department of Chemistry, IIT Madras. Free, and run by students.</footer>
    </div>
  );
}
