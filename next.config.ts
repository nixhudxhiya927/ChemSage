import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/** The configured Supabase origin (covers custom domains), plus the standard hosted domain. */
function supabaseOrigins() {
  const origins = ["https://*.supabase.co", "wss://*.supabase.co"];
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    if (url.protocol === "https:") origins.push(url.origin, `wss://${url.host}`);
  } catch {
    // Not configured: demo mode makes no network calls to Supabase.
  }
  return origins.join(" ");
}

/*
 * Content-Security-Policy. Scripts and styles may only come from this site
 * ('unsafe-inline' covers the theme bootstrap script and Next's inline data),
 * the page can't be framed (clickjacking), and data/images only flow to and
 * from this site and Supabase.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseOrigins()}`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabaseOrigins()}${isDev ? " ws://localhost:* ws://127.0.0.1:*" : ""}`,
  `media-src 'self' blob: ${supabaseOrigins()}`,
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The dev-tools badge floats over page content in previews; the overlay still shows build errors
  devIndicators: false,
  reactStrictMode: true,
  // Sections that were renamed or retired keep their old links working
  async redirects() {
    return [
      { source: "/archive", destination: "/papers", permanent: true },
      { source: "/archive/:path*", destination: "/papers", permanent: true },
      { source: "/hub/:path*", destination: "/people", permanent: false },
      { source: "/hub", destination: "/people", permanent: false },
      { source: "/groups/:path*", destination: "/people", permanent: false },
      { source: "/groups", destination: "/people", permanent: false },
      { source: "/tasks", destination: "/dashboard", permanent: false },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Signed-in pages and API responses must never be cached by shared caches
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default nextConfig;
