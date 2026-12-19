import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";

export async function proxy(request: NextRequest) {
  // Demo mode: there is no backend to authenticate against and no real data to
  // protect, so the client-side route gates (which read the demo session) decide.
  if (!isSupabaseConfigured()) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // IMPORTANT: use getUser() not getSession() — getUser() validates the JWT server-side
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isAuthRoute =
    path.startsWith("/login") ||
    path.startsWith("/signup") ||
    path.startsWith("/forgot-password");

  // Helper to copy cookies so we don't lose session state (like cleared invalid refresh tokens)
  const applyCookies = (response: NextResponse) => {
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      response.cookies.set(cookie.name, cookie.value, {
        domain: cookie.domain,
        path: cookie.path,
        maxAge: cookie.maxAge,
        expires: cookie.expires,
        httpOnly: cookie.httpOnly,
        secure: cookie.secure,
        sameSite: cookie.sameSite,
      });
    });
    return response;
  };

  // Allow unauthenticated access to auth routes and the root landing page
  if (!user && !isAuthRoute && path !== "/") {
    const redirectUrl = new URL("/login", request.url);
    redirectUrl.searchParams.set("next", path);
    return applyCookies(NextResponse.redirect(redirectUrl));
  }

  // Redirect authenticated users away from auth pages to their default workspace
  if (user && isAuthRoute) {
    return applyCookies(NextResponse.redirect(new URL("/dashboard", request.url)));
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - api (API routes)
     * - images/assets
     * - media (avatars and banners) and pdfjs (the PDF viewer's worker and data files)
     */
    '/((?!_next/static|_next/image|favicon.ico|api|media/|pdfjs/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mjs|wasm|bcmap|pfb|icc)$).*)',
  ],
};
