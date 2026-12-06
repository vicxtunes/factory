import { withTeam } from "@repo/lib/socia/auth";
import { clientAccounts } from "@repo/lib/socia/server";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/socia/clients/:id/accounts — the client's connected pages.
export const GET = (req: Request, ctx: Ctx) =>
  withTeam(req, async () => {
    const { id } = await ctx.params;
    return Response.json(await clientAccounts(id));
  });
