import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// The staff app (factory.<domain>): /, /factory, /graphics, /dashboard,
// /display, /chat, /support. The client portal is its own app (apps/client);
// old /client-side links that still land here (bookmarks, shared links) are
// sent there.
// Also refreshes the Supabase Auth session cookie on dashboard requests —
// the only surface that signs in with Supabase Auth (email + password);
// workers and designers carry their own signed session cookies
// (see packages/lib/auth/cookies.ts) and don't need this.
// Also adds CORS to the Socia JSON API (/api/socia), which the Socia web build
// (socia.amingltd.com) calls cross-origin.
// (Next.js 16 renamed Middleware -> Proxy; runtime is nodejs.)

const LEGACY_CLIENT_BASE = "/client-side";

const within = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

const needsSession = (pathname: string) => within(pathname, "/dashboard");

// Origins allowed to call /api/socia from a browser. Bearer tokens, not
// cookies, so no credentials mode is required.
const ALLOWED_ORIGINS = new Set([
  "https://socia.amingltd.com",
  "http://localhost:8080", // Flutter web dev (flutter run -d chrome --web-port 8080)
]);

const allowedOrigin = (request: NextRequest): string | null => {
  const origin = request.headers.get("origin");
  return origin && ALLOWED_ORIGINS.has(origin) ? origin : null;
};

const withCors = (response: NextResponse, origin: string): NextResponse => {
  response.headers.set("Access-Control-Allow-Origin", origin);
  response.headers.set("Vary", "Origin");
  response.headers.set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  response.headers.set("Access-Control-Max-Age", "86400");
  return response;
};

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // The Socia web build calls /api/socia cross-origin: answer the preflight and
  // tag responses with CORS. These requests need no session or legacy redirect.
  if (within(pathname, "/api/socia")) {
    const origin = allowedOrigin(request);
    if (request.method === "OPTIONS") {
      const res = new NextResponse(null, { status: 204 });
      return origin ? withCors(res, origin) : res;
    }
    const res = NextResponse.next({ request });
    return origin ? withCors(res, origin) : res;
  }

  const clientOrigin = process.env.NEXT_PUBLIC_CLIENT_ORIGIN;
  if (clientOrigin && within(pathname, LEGACY_CLIENT_BASE)) {
    const rest = pathname.slice(LEGACY_CLIENT_BASE.length) || "/";
    return NextResponse.redirect(new URL(`${rest}${search}`, clientOrigin));
  }

  const next = () => NextResponse.next({ request });

  let response = next();

  if (!needsSession(pathname)) return response;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = next();
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Refreshes the token when it is about to expire; verified locally, so no
  // round trip to Supabase Auth on every request (see getDashboardSession).
  await supabase.auth.getClaims();

  return response;
}

export const config = {
  // Everything except Next internals, the service worker route and static
  // files (anything with a file extension: icons, manifest, images).
  matcher: ["/((?!_next|serwist|.*\\..*).*)"],
};
