import { mediaZipResponse } from "@repo/lib/storage/media-zip";

export async function GET(request: Request, { params }: { params: Promise<{ orderItemId: string }> }) {
  return mediaZipResponse(request, (await params).orderItemId);
}
