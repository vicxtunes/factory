import { withTeam } from "@repo/lib/socia/auth";
import { analytics } from "@repo/lib/socia/server";

const DAYS = new Set([7, 30, 90]);

// GET /api/socia/analytics?clientId=&days=7|30|90 — pages, posts, totals and
// follower history (all clients when clientId is omitted).
export const GET = (req: Request) =>
  withTeam(req, async () => {
    const params = new URL(req.url).searchParams;
    const clientId = params.get("clientId") ?? undefined;
    const asked = Number(params.get("days"));
    const days = DAYS.has(asked) ? asked : 7;
    return Response.json(await analytics(clientId, days));
  });
