import "server-only";

import { createHash } from "node:crypto";
import * as zlib from "node:zlib";

import { requireMediaUploadAccess } from "@repo/lib/auth/session";
import { createAdminClient } from "@repo/lib/supabase/admin";

// Bundles every uploaded file on one order item into a single .zip, served at
// /api/order-items/<id>/media-zip by both apps (staff and client portal).
// `?ids=` limits it to those files (staff's "download the pending ones").
//
// Supervisor, 2026-11-28 (big photo sets, 3 GB+, failing): the zip is laid out
// before the first byte goes out. Files are stored as they are (photos and
// videos are already compressed), so every byte's place is known from the
// files' sizes. That gives:
// - a Content-Length, so the browser shows a real percentage;
// - resuming: a broken download asks for the rest (Range) and gets exactly
//   the bytes it's missing, instead of starting a 3 GB zip over;
// - streaming: one file at a time from storage, at the browser's pace, so the
//   server never holds the zip in memory;
// - zip64 once a zip passes 4 GB (only then: older unzip tools read the rest).
//
// Each file's checksum (CRC-32) is only known once it has been read; it goes
// after the file (a "data descriptor") and in the list at the end. A resumed
// download needs the checksums of files sent before the break: they're kept
// in memory here, and read again from storage (server to storage, not over the
// client's connection) if the server restarted in between.

const MAX32 = 0xffffffff;
const MAX16 = 0xffff;

type Entry = {
  url: string;
  name: Uint8Array;
  size: number;
  dosTime: number;
  dosDate: number;
  offset: number;
  zip64: boolean;
};

// Checksums by file (address + size), kept for resumed downloads.
const crcs = new Map<string, number>();
const crcKey = (e: Entry) => `${e.url}|${e.size}`;
function keepCrc(e: Entry, crc: number) {
  if (crcs.size > 20000) crcs.delete(crcs.keys().next().value!);
  crcs.set(crcKey(e), crc);
}

// Node 22+ has a fast built-in; the table is for older ones.
const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const builtinCrc = (zlib as { crc32?: (data: Uint8Array, value?: number) => number }).crc32;
function crc32(data: Uint8Array, value = 0): number {
  if (builtinCrc) return builtinCrc(data, value);
  let c = ~value >>> 0;
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

/** The file's size, from storage (a 1-byte request: every storage answers those). */
async function sizeOf(url: string): Promise<number | null> {
  const res = await fetch(url, { headers: { Range: "bytes=0-0" } }).catch(() => null);
  if (!res) return null;
  void res.body?.cancel();
  // 416: an empty file has no first byte ("bytes */0").
  if (res.status === 206 || res.status === 416) {
    const total = Number(res.headers.get("Content-Range")?.split("/")[1]);
    return Number.isFinite(total) ? total : null;
  }
  if (res.ok) {
    const length = Number(res.headers.get("Content-Length"));
    return Number.isFinite(length) && res.headers.has("Content-Length") ? length : null;
  }
  return null;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

// DOS date and time (the zip's), in Uganda time.
function dos(iso: string): { dosTime: number; dosDate: number } {
  const d = new Date(new Date(iso).getTime() + 3 * 3600_000);
  const year = Math.max(1980, d.getUTCFullYear());
  return {
    dosTime: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2),
    dosDate: ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  };
}

class Bytes {
  private view: DataView;
  readonly bytes: Uint8Array;
  private at = 0;
  constructor(length: number) {
    this.bytes = new Uint8Array(length);
    this.view = new DataView(this.bytes.buffer);
  }
  u16(v: number) {
    this.view.setUint16(this.at, v, true);
    this.at += 2;
    return this;
  }
  u32(v: number) {
    this.view.setUint32(this.at, v >>> 0, true);
    this.at += 4;
    return this;
  }
  u64(v: number) {
    this.view.setBigUint64(this.at, BigInt(v), true);
    this.at += 8;
    return this;
  }
  raw(b: Uint8Array) {
    this.bytes.set(b, this.at);
    this.at += b.length;
    return this;
  }
}

// Bit 3: sizes and checksum also follow the data; bit 11: names are UTF-8.
const FLAGS = 0x0808;
const version = (e: Entry) => (e.zip64 ? 45 : 20);

const localLength = (e: Entry) => 30 + e.name.length + (e.zip64 ? 20 : 0);
function localHeader(e: Entry): Uint8Array {
  const b = new Bytes(localLength(e))
    .u32(0x04034b50)
    .u16(version(e))
    .u16(FLAGS)
    .u16(0) // stored
    .u16(e.dosTime)
    .u16(e.dosDate)
    .u32(0) // checksum: after the data
    .u32(e.zip64 ? MAX32 : e.size)
    .u32(e.zip64 ? MAX32 : e.size)
    .u16(e.name.length)
    .u16(e.zip64 ? 20 : 0)
    .raw(e.name);
  if (e.zip64) b.u16(0x0001).u16(16).u64(e.size).u64(e.size);
  return b.bytes;
}

const descriptorLength = (e: Entry) => (e.zip64 ? 24 : 16);
function descriptor(e: Entry, crc: number): Uint8Array {
  const b = new Bytes(descriptorLength(e)).u32(0x08074b50).u32(crc);
  return (e.zip64 ? b.u64(e.size).u64(e.size) : b.u32(e.size).u32(e.size)).bytes;
}

const centralLength = (e: Entry) => 46 + e.name.length + (e.zip64 ? 28 : 0);
function central(e: Entry, crc: number): Uint8Array {
  const b = new Bytes(centralLength(e))
    .u32(0x02014b50)
    .u16(version(e))
    .u16(version(e))
    .u16(FLAGS)
    .u16(0)
    .u16(e.dosTime)
    .u16(e.dosDate)
    .u32(crc)
    .u32(e.zip64 ? MAX32 : e.size)
    .u32(e.zip64 ? MAX32 : e.size)
    .u16(e.name.length)
    .u16(e.zip64 ? 28 : 0)
    .u16(0) // comment
    .u16(0) // disk
    .u16(0) // internal attributes
    .u32(0) // external attributes
    .u32(e.zip64 ? MAX32 : e.offset)
    .raw(e.name);
  if (e.zip64) b.u16(0x0001).u16(24).u64(e.size).u64(e.size).u64(e.offset);
  return b.bytes;
}

function ending(count: number, cdStart: number, cdSize: number): Uint8Array {
  const big = count >= MAX16 || cdStart >= MAX32 || cdSize >= MAX32;
  const b = new Bytes((big ? 56 + 20 : 0) + 22);
  if (big) {
    const at = cdStart + cdSize;
    b.u32(0x06064b50).u64(44).u16(45).u16(45).u32(0).u32(0).u64(count).u64(count).u64(cdSize).u64(cdStart);
    b.u32(0x07064b50).u32(0).u64(at).u32(1);
  }
  b.u32(0x06054b50)
    .u16(0)
    .u16(0)
    .u16(big ? MAX16 : count)
    .u16(big ? MAX16 : count)
    .u32(big ? MAX32 : cdSize)
    .u32(big ? MAX32 : cdStart)
    .u16(0);
  return b.bytes;
}

/** Reads a file from storage, from `from`, piece by piece; checks it's the size we laid out. */
async function* read(e: Entry, from: number): AsyncGenerator<Uint8Array> {
  const res = await fetch(e.url, from ? { headers: { Range: `bytes=${from}-` } } : undefined);
  if (!res.ok || !res.body || (from && res.status !== 206)) throw new Error(`Storage didn't send ${e.url}`);
  let got = from;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    got += chunk.length;
    yield chunk;
  }
  if (got !== e.size) throw new Error(`${e.url} changed size while zipping`);
}

async function checksum(e: Entry): Promise<number> {
  const known = crcs.get(crcKey(e));
  if (known !== undefined) return known;
  let crc = 0;
  for await (const chunk of read(e, 0)) crc = crc32(chunk, crc);
  keepCrc(e, crc);
  return crc;
}

/** The zip's bytes from `start` to `end` (inclusive). */
async function* zipBytes(entries: Entry[], cdStart: number, start: number, end: number): AsyncGenerator<Uint8Array> {
  // The part of a piece placed at `at` that falls inside the window.
  const clip = (at: number, piece: Uint8Array) => piece.subarray(Math.max(0, start - at), Math.max(0, end + 1 - at));
  const inside = (at: number, length: number) => at + length > start && at <= end;

  for (const e of entries) {
    let at = e.offset;
    const header = localHeader(e);
    if (inside(at, header.length)) yield clip(at, header);
    at += header.length;
    if (at > end) return;

    const dataAt = at;
    let crc: number | undefined;
    if (inside(dataAt, e.size)) {
      const skip = Math.max(0, start - dataAt);
      const known = crcs.get(crcKey(e));
      if (skip && known !== undefined) {
        // Resuming inside this file and its checksum is known: only the rest.
        let pos = dataAt + skip;
        for await (const chunk of read(e, skip)) {
          if (pos > end) break;
          yield clip(pos, chunk);
          pos += chunk.length;
        }
        crc = known;
      } else {
        let pos = dataAt;
        let sum = 0;
        for await (const chunk of read(e, 0)) {
          sum = crc32(chunk, sum);
          if (inside(pos, chunk.length)) yield clip(pos, chunk);
          pos += chunk.length;
        }
        crc = sum;
        keepCrc(e, sum);
      }
    }
    at = dataAt + e.size;
    if (at > end) return;

    const length = descriptorLength(e);
    if (inside(at, length)) yield clip(at, descriptor(e, crc ?? (await checksum(e))));
    if (at + length > end) return;
  }

  let at = cdStart;
  for (const e of entries) {
    const length = centralLength(e);
    if (inside(at, length)) yield clip(at, central(e, await checksum(e)));
    at += length;
    if (at > end) return;
  }
  const tail = ending(entries.length, cdStart, at - cdStart);
  if (inside(at, tail.length)) yield clip(at, tail);
}

export async function mediaZipResponse(request: Request, orderItemId: string, onlyIds?: string[]): Promise<Response> {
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
    .select("id, file_name, secure_url, cloudinary_public_id, storage_path, uploaded_at")
    .eq("order_item_id", orderItemId);
  if (onlyIds?.length) query = query.in("id", onlyIds);
  const { data: media, error } = await query;

  if (error || !media || media.length === 0) {
    return new Response("No files found.", { status: 404 });
  }

  // Pasted links (Drive/Dropbox/etc.) aren't guaranteed to be raw,
  // directly-fetchable file bytes — skip them rather than risk zipping an
  // HTML share page instead of the actual file. Always the same order, so a
  // resumed download lines up with the first one.
  const files = media
    .filter((file) => file.cloudinary_public_id || file.storage_path)
    .sort((a, b) => a.uploaded_at.localeCompare(b.uploaded_at) || a.id.localeCompare(b.id));
  // A file storage can't give is left out, as before.
  const sizes = await mapLimit(files, 8, (file) => sizeOf(file.secure_url));

  const usedNames = new Set<string>();
  const encoder = new TextEncoder();
  const entries: Entry[] = [];
  let pos = 0;
  files.forEach((file, i) => {
    const size = sizes[i];
    if (size === null) return;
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
    const entry: Entry = { url: file.secure_url, name: encoder.encode(name), size, ...dos(file.uploaded_at), offset: pos, zip64: size >= MAX32 || pos >= MAX32 };
    entries.push(entry);
    pos += localLength(entry) + size + descriptorLength(entry);
  });
  if (!entries.length) return new Response("Nothing to download.", { status: 404 });

  const cdStart = pos;
  const cdSize = entries.reduce((sum, e) => sum + centralLength(e), 0);
  const total = cdStart + cdSize + ending(entries.length, cdStart, cdSize).length;

  // Changes when the files do: a resume of an older zip starts over.
  const etag = `"${createHash("sha1")
    .update(entries.map((e) => `${e.url}|${e.size}|${e.offset}`).join("\n"))
    .digest("hex")
    .slice(0, 20)}"`;

  const zipName = (item ? `${item.order.order_no}-${item.product}` : orderItemId).replace(/[^a-zA-Z0-9._-]+/g, "-");
  const headers: Record<string, string> = {
    "Content-Type": "application/zip",
    "Content-Disposition": `attachment; filename="${zipName}.zip"`,
    "Cache-Control": "no-store",
    "Accept-Ranges": "bytes",
    ETag: etag,
    // Nginx passes it on as it comes, instead of holding it back.
    "X-Accel-Buffering": "no",
  };

  let start = 0;
  let end = total - 1;
  const range = request.headers.get("Range")?.match(/^bytes=(\d+)-(\d*)$/);
  const ifRange = request.headers.get("If-Range");
  if (range && (!ifRange || ifRange === etag)) {
    start = Number(range[1]);
    if (range[2]) end = Math.min(end, Number(range[2]));
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
    headers["Content-Range"] = `bytes ${start}-${end}/${total}`;
  }
  headers["Content-Length"] = String(end - start + 1);

  const bytes = zipBytes(entries, cdStart, start, end);
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await bytes.next();
        if (done) controller.close();
        else if (value.length) controller.enqueue(value);
      } catch (err) {
        controller.error(err);
      }
    },
    async cancel() {
      await bytes.return(undefined);
    },
  });

  return new Response(body, { status: headers["Content-Range"] ? 206 : 200, headers });
}
