import { z } from "zod";

import { parseInput } from "@repo/lib/kernel/core";
import { withTeam } from "@repo/lib/socia/auth";
import { createMediaUpload } from "@repo/lib/socia/server";

const bodySchema = z.object({ fileName: z.string().trim().min(1).max(300) });

// POST /api/socia/media/upload-url — a signed URL to upload a photo/video to,
// plus the public URL to attach to a post.
export const POST = (req: Request) =>
  withTeam(req, async () => {
    const { fileName } = parseInput(bodySchema, await req.json().catch(() => ({})));
    return Response.json(await createMediaUpload(fileName));
  });
