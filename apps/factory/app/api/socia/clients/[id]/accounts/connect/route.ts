import { z } from "zod";

import { parseInput } from "@repo/lib/kernel/core";
import { appOrigin, withTeam } from "@repo/lib/socia/auth";
import { platformSchema } from "@repo/lib/socia/core";
import { connectLink } from "@repo/lib/socia/server";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({ platform: platformSchema });

// POST /api/socia/clients/:id/accounts/connect — a Zernio sign-in link to
// connect (or reconnect) a page; the person returns to /socia/connected.
export const POST = (req: Request, ctx: Ctx) =>
  withTeam(req, async () => {
    const { id } = await ctx.params;
    const { platform } = parseInput(bodySchema, await req.json().catch(() => ({})));
    const url = await connectLink(id, platform, `${appOrigin(req)}/socia/connected`);
    return Response.json({ url });
  });
