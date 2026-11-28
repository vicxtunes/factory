import "server-only";

import { Zip, ZipPassThrough } from "fflate";

import { requireMediaUploadAccess } from "@repo/lib/auth/session";
import { createAdminClient } from "@repo/lib/supabase/admin";

// Bundles every uploaded file on one order item into a single .zip —
// MediaLinks.tsx only offers one-file-at-a-time downloads, which gets
// tedious once an item has more than a couple of photos attached. Served at
// /api/order-items/<id>/media-zip by both apps (staff and client portal).
// `onlyIds` limits it to those files (staff's "download the pending ones").
export async function mediaZipResponse(orderItemId: string, onlyIds?: string[]): Promise<Response> {
  try {
    await requireMediaUploadAccess();
  } catch {
    return new Response("Not signed in.", { status: 401 });
  }

  const admin = createAdminClient();

  const { data: item } = await admin
    .from("order_items")
    .select("product, order:orders!inner (order_no)")
    .eq("id", orderItemId)
    .single<{ product: string; order: { order_no: string } }>();

  let query = admin
    .from("order_item_media")
    .select("file_name, secure_url, cloudinary_public_id, storage_path")
    .eq("order_item_id", orderItemId);
  if (onlyIds?.length) query = query.in("id", onlyIds);
  const { data: media, error } = await query;

  if (error || !media || media.length === 0) {
    return new Response("No files found.", { status: 404 });
  }

  // Pasted links (Drive/Dropbox/etc.) aren't guaranteed to be raw,
  // directly-fetchable file bytes — skip them rather than risk zipping an
  // HTML share page instead of the actual file.
  const usedNames = new Set<string>();
  const files = media
    .filter((file) => file.cloudinary_public_id || file.storage_path)
    .map((file) => {
      // Some Cloudinary-era rows have file_name set to the full
      // folder-qualified public_id (e.g. "orders/2026-0001/Board/xyz")
      // rather than a plain filename — a "/" would bury the file in nested,
      // extension-less folders instead of zipping it flat. Fall back to the
      // delivery URL's last path segment (always a real filename) whenever
      // file_name still looks like a path.
      let name = file.file_name || "file";
      if (name.includes("/")) {
        try {
          const path = new URL(file.secure_url).pathname;
          name = decodeURIComponent(path.slice(path.lastIndexOf("/") + 1)) || "file";
        } catch {
          name = name.slice(name.lastIndexOf("/") + 1) || "file";
        }
      }
      while (usedNames.has(name)) name = `dup-${name}`;
      usedNames.add(name);
      return { name, url: file.secure_url };
    });

  // Supervisor, 2026-11-28 (big downloads failing): the zip used to be built
  // whole in memory before the first byte went out, so a big order kept the
  // browser (and Nginx) waiting with nothing, and could run the server out of
  // memory. Now it streams: one file at a time, straight from storage into the
  // zip, at the pace the browser takes it. Files are stored as they are (photos
  // and videos are already compressed). A file storage can't give is left out,
  // as before; the first one is fetched before answering, so a zip with
  // nothing in it is still a 404.
  let next = 0;
  async function open(): Promise<{ name: string; reader: ReadableStreamDefaultReader<Uint8Array> } | null> {
    while (next < files.length) {
      const file = files[next++];
      const res = await fetch(file.url).catch(() => null);
      if (res?.ok && res.body) return { name: file.name, reader: res.body.getReader() };
    }
    return null;
  }

  let current = await open();
  if (!current) return new Response("Nothing to download.", { status: 404 });

  const zip = new Zip();
  let entry: ZipPassThrough | null = null;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      zip.ondata = (err, chunk, final) => {
        if (err) return controller.error(err);
        controller.enqueue(chunk);
        if (final) controller.close();
      };
    },
    // Each pull moves one piece of one file into the zip.
    async pull() {
      if (!current) return;
      if (!entry) {
        entry = new ZipPassThrough(current.name);
        zip.add(entry);
      }
      const { done, value } = await current.reader.read();
      if (!done) return entry.push(value);
      entry.push(new Uint8Array(0), true);
      entry = null;
      current = await open();
      if (!current) zip.end();
    },
    cancel() {
      void current?.reader.cancel();
      zip.terminate();
    },
  });

  const zipName = (item ? `${item.order.order_no}-${item.product}` : orderItemId).replace(
    /[^a-zA-Z0-9._-]+/g,
    "-",
  );

  return new Response(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${zipName}.zip"`,
      "Cache-Control": "no-store",
      // Nginx passes it on as it comes, instead of holding it back.
      "X-Accel-Buffering": "no",
    },
  });
}
