import { parseInput } from "@repo/lib/kernel/core";
import { withTeam } from "@repo/lib/socia/auth";
import { postInputSchema } from "@repo/lib/socia/core";
import { createPost, listPosts } from "@repo/lib/socia/server";

// GET /api/socia/posts?clientId= — posts (all clients, or one), newest first.
export const GET = (req: Request) =>
  withTeam(req, async () => {
    const clientId = new URL(req.url).searchParams.get("clientId") ?? undefined;
    return Response.json(await listPosts(clientId));
  });

// POST /api/socia/posts — create a post (now / schedule / draft).
export const POST = (req: Request) =>
  withTeam(req, async (team) => {
    const input = parseInput(postInputSchema, await req.json().catch(() => ({})));
    return Response.json(await createPost(input, team.name), { status: 201 });
  });
