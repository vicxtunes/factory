import "server-only";

// Socia API auth: every /api/socia request carries the team member's Supabase
// access token (they sign in with email+password in the app). We verify the
// token, then confirm it maps to an active boss/supervisor `profiles` row —
// the same gate as the dashboard's getDashboardSession, as a bearer check.

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { AppError } from "@repo/lib/kernel/core";
import { createAdminClient } from "@repo/lib/supabase/admin";

import { SociaAuthError } from "./core";

export interface SociaTeam {
  userId: string;
  role: string;
  name: string;
}

/** Dashboard roles allowed to use Socia. */
const ALLOWED = new Set(["boss", "supervisor"]);

function bearer(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  return scheme?.toLowerCase() === "bearer" && token ? token.trim() : null;
}

/** Verifies the caller and returns the team member, or throws SociaAuthError. */
export async function requireSociaTeam(req: Request): Promise<SociaTeam> {
  const token = bearer(req);
  if (!token) throw new SociaAuthError("Sign in to use Socia.", 401);

  // A keyless client purely to validate the passed token against Supabase Auth.
  const sb = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
  const { data, error } = await sb.auth.getUser(token);
  const user = data?.user;
  if (error || !user) throw new SociaAuthError("Your session has expired. Sign in again.", 401);

  const { data: profile } = await createAdminClient()
    .from("profiles")
    .select("role, full_name, suspended_at")
    .eq("id", user.id)
    .maybeSingle<{ role: string; full_name: string | null; suspended_at: string | null }>();

  if (!profile || profile.suspended_at) throw new SociaAuthError("Your account can't use Socia.", 403);
  if (!ALLOWED.has(profile.role)) throw new SociaAuthError("Socia is for bosses and supervisors.", 403);

  return { userId: user.id, role: profile.role, name: profile.full_name ?? "Team member" };
}

/** Turns an error thrown while handling a request into a JSON response.
 *  AppError (SociaError, plus validation errors from parseInput) → 400. */
export function sociaErrorResponse(err: unknown): Response {
  if (err instanceof SociaAuthError) {
    return Response.json({ error: err.message }, { status: err.status });
  }
  if (err instanceof AppError) {
    return Response.json({ error: err.message }, { status: 400 });
  }
  console.error("socia:", err);
  return Response.json({ error: "Something went wrong." }, { status: 500 });
}

/** This app's public origin, for links Zernio sends the person back to. */
export function appOrigin(req: Request): string {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Authenticates the request, runs the handler, and maps any error to JSON. */
export async function withTeam(
  req: Request,
  handler: (team: SociaTeam) => Promise<Response>,
): Promise<Response> {
  try {
    const team = await requireSociaTeam(req);
    return await handler(team);
  } catch (err) {
    return sociaErrorResponse(err);
  }
}
