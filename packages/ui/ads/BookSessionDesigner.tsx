"use client";

// The "Book a Session" flyer's editor and preview (drawing in ./bookSession).
// A dark, pro services flyer built from the business's photo, services and
// contact numbers — everything editable — then downloaded or used as an ad.
// It shares the flyer source (where the data comes from and where a flyer is
// saved) with the price-list flyer, so the Aming team can make it for any
// managed business (./PriceListDesigner, packages/lib/managed).

import { useEffect, useRef, useState } from "react";

import { Button } from "@repo/ui/Button";
import { Field, TextArea, TextInput } from "@repo/ui/Field";
import { FormSheet } from "@repo/ui/FormSheet";
import { Close, Download, Megaphone, Plus } from "@repo/ui/social/editor/icons";
import { toast } from "@repo/ui/Toaster";

import { putSigned, resizeForUpload } from "../photos/browser";
import { bookSessionDefaults, draw, type BookSessionValues } from "./bookSession";
import { ACCENTS, H, W, type Accent } from "./flyer";
import { OWN_BUSINESS, type FlyerForAd, type FlyerSource } from "./PriceListDesigner";

type Photo = { id: string; thumbUrl: string; largeUrl: string };

async function bitmap(url: string | null): Promise<ImageBitmap | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return await createImageBitmap(await res.blob());
  } catch {
    return null;
  }
}

function readFont(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** A sample of the flyer for the templates gallery, from the business's own work. */
export function BookSessionPreview({ source = OWN_BUSINESS }: { source?: FlyerSource }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "drawn" | "none">("loading");
  useEffect(() => {
    let live = true;
    void (async () => {
      const r = await source.priceList();
      if (!r.ok) return live && setState("none");
      const [choices] = await Promise.all([source.photoChoices()]);
      const photos = choices.ok ? choices.data!.flatMap((a) => a.photos) : [];
      const svcPhotos = r.data!.services.flatMap((s) => s.photos);
      const pick = svcPhotos[0] ?? photos[0] ?? null;
      const font = readFont("--font-flyer-body", "sans-serif");
      const headFont = readFont("--font-flyer", font);
      await Promise.all([300, 500, 700, 800].flatMap((w) => [document.fonts.load(`${w} 40px ${font}`), document.fonts.load(`${w} 40px ${headFont}`)])).catch(() => {});
      const [photo, logo, camera] = await Promise.all([bitmap(pick?.thumbUrl ?? null), bitmap(r.data!.logoUrl), bitmap("/flyer/camera.webp")]);
      if (!live || !ref.current) return;
      const values = bookSessionDefaults(r.data!);
      draw(ref.current, 480, { ...values, studioName: r.data!.studioName, font, headFont }, photo, logo, camera);
      setState("drawn");
    })();
    return () => {
      live = false;
    };
  }, [source]);
  return (
    <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#0b0b0d]">
      <canvas ref={ref} className={`block size-full ${state === "drawn" ? "" : "invisible"}`} />
      {state === "loading" ? <div className="absolute inset-0 animate-pulse bg-white/5" /> : null}
      {state === "none" ? <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/70">Add a service and a photo to see yours</p> : null}
    </div>
  );
}

export function BookSessionDesigner({ onClose, onUseAsAd, source = OWN_BUSINESS }: { onClose: () => void; onUseAsAd?: (flyer: FlyerForAd) => void; source?: FlyerSource }) {
  const preview = useRef<HTMLCanvasElement>(null);
  const [studioName, setStudioName] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [brandColor, setBrandColor] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [v, setV] = useState<BookSessionValues | null>(null);
  const [images, setImages] = useState<{ photo: ImageBitmap | null; logo: ImageBitmap | null }>({ photo: null, logo: null });
  const [camera, setCamera] = useState<ImageBitmap | null>(null);
  const [fonts, setFonts] = useState<{ font: string; headFont: string } | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof BookSessionValues>(key: K, value: BookSessionValues[K]) => setV((s) => (s ? { ...s, [key]: value } : s));

  useEffect(() => {
    void source.priceList().then((r) => {
      if (!r.ok) return setError(r.error);
      setStudioName(r.data!.studioName);
      setLogoUrl(r.data!.logoUrl);
      setBrandColor(r.data!.brandColor);
      setV(bookSessionDefaults(r.data!));
      const svcPhotos = r.data!.services.flatMap((s) => s.photos);
      if (svcPhotos[0]) setPhotoId(svcPhotos[0].id);
    });
    void source.photoChoices().then((r) => {
      if (!r.ok) return;
      const all = r.data!.flatMap((a) => a.photos);
      setPhotos(all);
      setPhotoId((id) => id ?? all[0]?.id ?? null);
    });
    const font = readFont("--font-flyer-body", "sans-serif");
    const headFont = readFont("--font-flyer", font);
    void Promise.all([300, 400, 500, 600, 700, 800].flatMap((w) => [document.fonts.load(`${w} 40px ${font}`), document.fonts.load(`${w} 40px ${headFont}`)]))
      .catch(() => {})
      .then(() => setFonts({ font, headFont }));
  }, [source]);

  const photo = photos.find((p) => p.id === photoId) ?? photos[0] ?? null;

  useEffect(() => {
    let live = true;
    void Promise.all([bitmap(photo?.largeUrl ?? null), bitmap(logoUrl)]).then(([p, l]) => live && setImages({ photo: p, logo: l }));
    return () => {
      live = false;
    };
  }, [photo?.largeUrl, logoUrl]);

  // The camera graphic is a fixed template asset — load it once.
  useEffect(() => {
    let live = true;
    void bitmap("/flyer/camera.webp").then((c) => live && setCamera(c));
    return () => {
      live = false;
    };
  }, []);

  const spec = v && fonts ? { ...v, studioName, font: fonts.font, headFont: fonts.headFont } : null;

  useEffect(() => {
    if (spec && preview.current) draw(preview.current, 1080, spec, images.photo, images.logo, camera);
  });

  async function useAsAd() {
    if (!spec || !onUseAsAd) return;
    setSaving("ad");
    try {
      const canvas = document.createElement("canvas");
      draw(canvas, 1080, spec, images.photo, images.logo, camera);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.92));
      if (!blob) throw new Error("This device couldn't make the flyer.");
      const r = await resizeForUpload(new File([blob], "flyer.jpg", { type: "image/jpeg" }));
      const album = await source.flyerAlbum();
      if (!album.ok) throw new Error(album.error);
      const start = await source.startUpload({ albumId: album.data!, files: [{ largeBytes: r.large.size, thumbBytes: r.thumb.size }] });
      if (!start.ok) throw new Error(start.error);
      const ticket = start.data![0]!;
      await Promise.all([putSigned(ticket.largeUrl, r.large, () => {}), putSigned(ticket.thumbUrl, r.thumb, () => {})]);
      const done = await source.confirmUpload({ albumId: album.data!, photoId: ticket.photoId, width: r.width, height: r.height, caption: "Book a session flyer" });
      if (!done.ok) throw new Error(done.error);
      const url = await new Promise<string>((res) => {
        const read = new FileReader();
        read.onload = () => res(String(read.result));
        read.readAsDataURL(r.thumb);
      });
      onUseAsAd({ albumId: album.data!, id: ticket.photoId, url, serviceSlug: "" });
    } catch (e) {
      toast.error("The flyer couldn't be saved for the ad", { description: e instanceof Error ? e.message : "Try again." });
      setSaving(null);
    }
  }

  async function save(width: number, label: string) {
    if (!spec) return;
    setSaving(label);
    await new Promise((r) => setTimeout(r, 30));
    try {
      const canvas = document.createElement("canvas");
      draw(canvas, width, spec, images.photo, images.logo, camera);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.95));
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error("too big");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${studioName} - book a session ${label}.jpg`.replace(/[\\/:*?"<>|]/g, "");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      toast.success(`${label} flyer saved`, { description: `${width} × ${Math.round((width * H) / W)} pixels.` });
    } catch {
      toast.error(`This device can't make the ${label} flyer`, { description: width > 4000 ? "Phones can't hold an 8K picture. Use a computer, or save the 4K one." : "Try again." });
    } finally {
      setSaving(null);
    }
  }

  return (
    <FormSheet open onClose={onClose} title="Book a session flyer" size="lg">
      {error ? <p className="text-sm text-error-600">{error}</p> : null}
      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="mx-auto w-full max-w-md">
          {spec ? <canvas ref={preview} className="aspect-[4/5] w-full rounded-xl shadow-theme-lg" /> : <div className="aspect-[4/5] w-full animate-pulse rounded-xl bg-gray-100 dark:bg-white/5" />}
        </div>
        <div className="space-y-4">
          <Field label="Headline">
            <TextArea value={v?.headline ?? ""} onChange={(e) => set("headline", e.target.value)} rows={2} maxLength={60} placeholder="Book a Session With Us" />
          </Field>

          <div>
            <p className="mb-2 text-xs font-medium text-muted">Services (with a tick)</p>
            <div className="space-y-2">
              {(v?.services ?? []).map((s, i) => (
                <div key={i} className="flex items-center gap-2">
                  <TextInput
                    value={s}
                    maxLength={40}
                    onChange={(e) => set("services", (v?.services ?? []).map((x, j) => (j === i ? e.target.value : x)))}
                    placeholder="Weddings"
                  />
                  <button type="button" aria-label="Remove" onClick={() => set("services", (v?.services ?? []).filter((_, j) => j !== i))} className="shrink-0 rounded-lg p-2 text-muted hover:bg-background">
                    <Close className="size-4" />
                  </button>
                </div>
              ))}
              {(v?.services.length ?? 0) < 7 ? (
                <Button type="button" size="sm" variant="secondary" onClick={() => set("services", [...(v?.services ?? []), ""])}>
                  <Plus className="size-4" /> Add service
                </Button>
              ) : null}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-muted">Contact numbers</p>
            <div className="space-y-2">
              {(v?.phones ?? []).map((p, i) => (
                <div key={i} className="flex items-center gap-2">
                  <TextInput value={p} maxLength={30} inputMode="tel" onChange={(e) => set("phones", (v?.phones ?? []).map((x, j) => (j === i ? e.target.value : x)))} placeholder="0555 531 362" />
                  <button type="button" aria-label="Remove" onClick={() => set("phones", (v?.phones ?? []).filter((_, j) => j !== i))} className="shrink-0 rounded-lg p-2 text-muted hover:bg-background">
                    <Close className="size-4" />
                  </button>
                </div>
              ))}
              {(v?.phones.length ?? 0) < 3 ? (
                <Button type="button" size="sm" variant="secondary" onClick={() => set("phones", [...(v?.phones ?? []), ""])}>
                  <Plus className="size-4" /> Add number
                </Button>
              ) : null}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-muted">Photo</p>
            {!photos.length ? (
              <p className="text-sm text-muted">The business has no photos in a public album or service gallery yet.</p>
            ) : (
              <div className="grid max-h-48 grid-cols-4 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-5" style={{ scrollbarWidth: "none" }}>
                {photos.map((p) => (
                  <button key={p.id} type="button" onClick={() => setPhotoId(p.id)} className={`aspect-square overflow-hidden rounded-lg ring-offset-2 ring-offset-surface ${photoId === p.id ? "ring-3 ring-brand-500" : "hover:opacity-80"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- a signed link to the business's photo */}
                    <img src={p.thumbUrl} alt="" className="size-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Photo across" hint="Move the subject.">
              <input type="range" min={0} max={1} step={0.01} value={v?.focus ?? 0.55} onChange={(e) => set("focus", Number(e.target.value))} className="w-full accent-brand-500" />
            </Field>
            <Field label="Photo size">
              <input type="range" min={1} max={2} step={0.01} value={v?.zoom ?? 1.15} onChange={(e) => set("zoom", Number(e.target.value))} className="w-full accent-brand-500" />
            </Field>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-muted">Accent</p>
            <div className="flex flex-wrap gap-2">
              {brandColor?.trim() ? (
                <button type="button" aria-label="Brand colour" title="Brand colour" onClick={() => set("accent", brandColor.trim())} className={`size-9 rounded-full border border-border ${v?.accent === brandColor.trim() ? "ring-2 ring-brand-500 ring-offset-2 ring-offset-surface" : ""}`} style={{ background: brandColor.trim() }} />
              ) : null}
              {(Object.keys(ACCENTS) as Accent[]).map((a) => (
                <button key={a} type="button" aria-label={a} title={a} onClick={() => set("accent", ACCENTS[a][0])} className={`size-9 rounded-full border border-border ${v?.accent === ACCENTS[a][0] ? "ring-2 ring-brand-500 ring-offset-2 ring-offset-surface" : ""}`} style={{ background: `linear-gradient(135deg, ${ACCENTS[a][0]}, ${ACCENTS[a][1]})` }} />
              ))}
            </div>
          </div>

          {logoUrl ? (
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={v?.showName ?? true} onChange={(e) => set("showName", e.target.checked)} />
              Show the name beside the logo
            </label>
          ) : null}

          <div className="grid gap-2">
            <Button className="min-h-11 font-semibold" disabled={!spec || !!saving} loading={saving === "8K"} onClick={() => save(7680, "8K")}>
              <Download className="size-4" /> Download 8K
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" disabled={!spec || !!saving} loading={saving === "4K"} onClick={() => save(3240, "4K")}>
                4K
              </Button>
              <Button variant="secondary" disabled={!spec || !!saving} loading={saving === "For ads"} onClick={() => save(1080, "For ads")}>
                For ads
              </Button>
            </div>
            {onUseAsAd ? (
              <Button variant="secondary" disabled={!spec || !!saving} loading={saving === "ad"} onClick={useAsAd}>
                <Megaphone className="size-4" /> Use as ad
              </Button>
            ) : null}
            <p className="text-xs text-muted">8K is for print; &ldquo;For ads&rdquo; is 1080 × 1350 for Facebook and Instagram.</p>
          </div>
        </div>
      </div>
    </FormSheet>
  );
}
