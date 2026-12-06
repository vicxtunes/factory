import { parseInput } from "@repo/lib/kernel/core";
import { withTeam } from "@repo/lib/socia/auth";
import { clientPatchSchema } from "@repo/lib/socia/core";
import { deleteClient, updateClient } from "@repo/lib/socia/server";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/socia/clients/:id — edit a client.
export const PATCH = (req: Request, ctx: Ctx) =>
  withTeam(req, async () => {
    const { id } = await ctx.params;
    const patch = parseInput(clientPatchSchema, await req.json().catch(() => ({})));
    return Response.json(await updateClient(id, patch));
  });

// DELETE /api/socia/clients/:id — remove a client (disconnects its pages too).
export const DELETE = (req: Request, ctx: Ctx) =>
  withTeam(req, async () => {
    const { id } = await ctx.params;
    await deleteClient(id);
    return new Response(null, { status: 204 });
  });
