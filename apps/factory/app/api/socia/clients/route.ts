import { parseInput } from "@repo/lib/kernel/core";
import { withTeam } from "@repo/lib/socia/auth";
import { clientInputSchema } from "@repo/lib/socia/core";
import { createClient, listClients } from "@repo/lib/socia/server";

// GET /api/socia/clients — every Socia client, by name.
export const GET = (req: Request) => withTeam(req, async () => Response.json(await listClients()));

// POST /api/socia/clients — add a client.
export const POST = (req: Request) =>
  withTeam(req, async (team) => {
    const input = parseInput(clientInputSchema, await req.json().catch(() => ({})));
    return Response.json(await createClient(input, team.userId), { status: 201 });
  });
