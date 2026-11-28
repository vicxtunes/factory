"use client";

// Downloads of order files, in the background. Supervisor, 2026-11-28: "the
// media fails to download most times, especially choosing where downloads go".
//
// Chrome only lets a page open Save As within about 5 seconds of the click,
// so it opens first, right on the click. After that the file goes on here, in
// the transfers store, not in the page that started it: the person can move
// around Aming while it comes in, and it shows in the transfers panel
// (TransferTray). It streams straight into the chosen file. When the
// connection breaks it waits for it to come back and carries on from where it
// stopped (asking only for the rest of the file); after a few failed tries it
// says so, with Try again. Nothing half-saved is left behind.
//
// Browsers without Save As (Firefox, Safari, phones) hand the file to their
// own downloader, which already works in the background and can resume.
import { toast } from "../Toaster";
import { useTransfers, type DownloadJob } from "./store";

type FileType = { description: string; accept: Record<string, string[]> };

type Writable = WritableStream<Uint8Array> & {
  write: (data: Uint8Array | { type: "truncate"; size: number }) => Promise<void>;
  close: () => Promise<void>;
  abort: () => Promise<void>;
};
type FileHandle = { createWritable: () => Promise<Writable> };

declare global {
  interface Window {
    showSaveFilePicker?: (options?: { suggestedName?: string; types?: FileType[] }) => Promise<FileHandle>;
  }
}

const TRIES = 6;

/** Aming said no (the file is gone, no access): trying again won't help. */
class Refused extends Error {}

// What each running download needs that the panel doesn't show.
const handles = new Map<string, { handle: FileHandle; onSaved?: () => void }>();

function patch(id: string, change: Partial<DownloadJob>) {
  useTransfers.setState((s) => ({ downloads: s.downloads.map((d) => (d.id === id ? { ...d, ...change } : d)) }));
}
const current = (id: string) => useTransfers.getState().downloads.find((d) => d.id === id);

/** How far it has got, for a button: "45%", or the MB so far when the size isn't known. */
export function downloadLabel({ got, total }: Pick<DownloadJob, "got" | "total">): string {
  if (total) return `${Math.min(99, Math.floor((got / total) * 100))}%`;
  return `${(got / 1048576).toFixed(got < 10485760 ? 1 : 0)} MB`;
}

/**
 * Saves `url` as `name`. Call it straight from the click (Save As needs it).
 * Resolves false when the person cancelled Save As; `onSaved` runs once the
 * whole file is saved, even if the page that started it has been left.
 */
export async function startDownload(url: string, name: string, options: { fileType?: FileType; onSaved?: () => void } = {}): Promise<boolean> {
  let handle: FileHandle | null = null;
  if (window.showSaveFilePicker) {
    try {
      handle = await window.showSaveFilePicker({ suggestedName: name, types: options.fileType ? [options.fileType] : undefined });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return false; // cancelled Save As
      // Anything else (blocked in a frame, a policy): the browser's downloader below.
    }
  }

  if (!handle) {
    // The servers send the file as an attachment with its real name, so `download` stays empty.
    const a = document.createElement("a");
    a.href = url;
    a.download = "";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    options.onSaved?.();
    return true;
  }

  const id = crypto.randomUUID();
  handles.set(id, { handle, onSaved: options.onSaved });
  useTransfers.setState((s) => ({ downloads: [...s.downloads, { id, name, url, state: "downloading", got: 0, total: 0 }] }));
  void run(id);
  return true;
}

/** Failed downloads go again, into the same file. */
export function retryDownloads() {
  for (const d of useTransfers.getState().downloads) {
    if (d.state !== "failed" || !handles.has(d.id)) continue;
    patch(d.id, { state: "downloading", got: 0, total: 0, note: undefined });
    void run(d.id);
  }
}

/** Takes finished and failed downloads off the list. */
export function clearDownloads() {
  const gone = useTransfers.getState().downloads.filter((d) => d.state !== "downloading");
  gone.forEach((d) => handles.delete(d.id));
  useTransfers.setState((s) => ({ downloads: s.downloads.filter((d) => !gone.includes(d)) }));
}

/** Resolves when the device is online again (at once if it is). */
function whenOnline(): Promise<void> {
  if (navigator.onLine) return Promise.resolve();
  return new Promise((resolve) => window.addEventListener("online", () => resolve(), { once: true }));
}

async function run(id: string) {
  const kept = handles.get(id);
  const job = current(id);
  if (!kept || !job) return;
  let file: Writable;
  try {
    file = await kept.handle.createWritable();
  } catch {
    patch(id, { state: "failed", note: "Couldn't write to the folder you chose. Try again, or choose another folder." });
    return;
  }

  let got = 0;
  // Which version of the file the bytes so far are from: a resume asks for the
  // rest only if it's still the same (If-Range), else the server sends it whole.
  let etag: string | null = null;
  for (let attempt = 1; ; attempt++) {
    try {
      // After a break, only the rest of the file.
      const headers: Record<string, string> = got ? { Range: `bytes=${got}-`, ...(etag ? { "If-Range": etag } : {}) } : {};
      const res = await fetch(job.url, { headers });
      if (res.status >= 400 && res.status < 500) throw new Refused("Aming couldn't find this file, or you can't download it.");
      if (!res.ok || !res.body) throw new Error("The server didn't answer.");
      if (!got || res.status !== 206) etag = res.headers.get("ETag");
      if (got && res.status !== 206) {
        // The server sent the whole file again: start the file over.
        await file.write({ type: "truncate", size: 0 });
        got = 0;
      }
      const total = got + (Number(res.headers.get("Content-Length")) || 0);
      patch(id, { got, total: total > got ? total : 0, note: undefined });

      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        await file.write(value);
        got += value.byteLength;
        patch(id, { got });
      }
      await file.close();
      patch(id, { state: "done", note: undefined });
      kept.onSaved?.();
      handles.delete(id);
      return;
    } catch (err) {
      if (!current(id)) return void file.abort().catch(() => {}); // taken off the list (signed out)
      const refused = err instanceof Refused;
      if (refused || attempt >= TRIES) {
        await file.abort().catch(() => {});
        const note = refused ? err.message : "The connection kept breaking. Nothing was saved.";
        patch(id, { state: "failed", note });
        toast.error(`${job.name} didn't download`, {
          description: note,
          action: refused ? undefined : { label: "Try again", onClick: retryDownloads },
        });
        return;
      }
      const at = current(id)?.total ? ` at ${downloadLabel({ got, total: current(id)!.total })}` : "";
      patch(id, { note: navigator.onLine ? `Connection broke${at}, carrying on…` : `Offline${at}. It carries on when the connection is back.` });
      await whenOnline();
      await new Promise((r) => setTimeout(r, Math.min(attempt * 3000, 15000)));
    }
  }
}
