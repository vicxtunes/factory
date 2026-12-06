import { parseInput } from "@repo/lib/kernel/core";
import { withTeam } from "@repo/lib/socia/auth";
import { postInputSchema } from "@repo/lib/socia/core";
import { deletePost, updatePost } from "@repo/lib/socia/server";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/socia/posts/:id — edit a draft or scheduled post.
export const PATCH = (req: Request, ctx: Ctx) =>
  withTeam(req, async () => {
    const { id } = await ctx.params;
    const input = parseInput(postInputSchema, await req.json().catch(() => ({})));
    return Response.json(await updatePost(id, input));
  });

// DELETE /api/socia/posts/:id — delete a post (and remove from Zernio if unposted).
export const DELETE = (req: Request, ctx: Ctx) =>
  withTeam(req, async () => {
    const { id } = await ctx.params;
    await deletePost(id);
    return new Response(null, { status: 204 });
  });
