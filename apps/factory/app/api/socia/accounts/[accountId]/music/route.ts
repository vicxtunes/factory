import { withTeam } from "@repo/lib/socia/auth";
import { musicTracks } from "@repo/lib/socia/server";

type Ctx = { params: Promise<{ accountId: string }> };

// GET /api/socia/accounts/:accountId/music — trending TikTok sounds for that
// page, for the post composer's music picker.
export const GET = (req: Request, ctx: Ctx) =>
  withTeam(req, async () => {
    const { accountId } = await ctx.params;
    return Response.json(await musicTracks(accountId));
  });
