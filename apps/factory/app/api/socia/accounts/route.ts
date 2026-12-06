import { withTeam } from "@repo/lib/socia/auth";
import { allAccounts } from "@repo/lib/socia/server";

// GET /api/socia/accounts — every page across all clients (dashboard).
export const GET = (req: Request) => withTeam(req, async () => Response.json(await allAccounts()));
