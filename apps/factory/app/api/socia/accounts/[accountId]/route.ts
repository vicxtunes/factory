import { withTeam } from "@repo/lib/socia/auth";
import { disconnectAccount } from "@repo/lib/socia/server";

type Ctx = { params: Promise<{ accountId: string }> };

// DELETE /api/socia/accounts/:accountId — disconnect a page from its client.
export const DELETE = (req: Request, ctx: Ctx) =>
  withTeam(req, async () => {
    const { accountId } = await ctx.params;
    await disconnectAccount(accountId);
    return new Response(null, { status: 204 });
  });
