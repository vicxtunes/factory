"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@repo/ui/Button";
import { Field, Select, TextArea } from "@repo/ui/Field";
import { FormSheet } from "@repo/ui/FormSheet";
import { Download } from "@repo/ui/social/editor/icons";
import { readableUrl } from "@repo/ui/social/editor/model";
import { toast } from "@repo/ui/Toaster";
import { adPhotoChoices, priceList } from "@repo/lib/ads/actions";
import type { PriceListData } from "@repo/lib/ads/server";

import { ACCENTS, H, W, draw, type Accent, type Spec } from "./flyer";

/**
 * A price-list flyer for one service (owner, 2026-12-01, from a flyer they liked): the business's
 * photo full bleed with the subject on the right, a dark wash on the left, its logo and name, up
 * to three packages as coloured tabs with what each includes and a big price, and a note at the
 * bottom. Drawn in the browser at any size from one 1080 × 1350 layout: 8K (7680 × 9600) to
 * download and print, 1080 × 1350 for a Facebook / Instagram ad.
 */

type Photo = { id: string; thumbUrl: string; largeUrl: string };

async function bitmap(url: string | null): Promise<ImageBitmap | null> {
  if (!url) return null;
  try {
    const res = await fetch(readableUrl(url));
    if (!res.ok) return null;
    return await createImageBitmap(await res.blob());
  } catch {
    return null;
  }
}

function fontFamily(): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--font-outfit").trim();
  return v || "sans-serif";
}

export function PriceListDesigner({ onClose }: { onClose: () => void }) {
  const preview = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState<PriceListData | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [serviceSlug, setServiceSlug] = useState("");
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [accent, setAccent] = useState<Accent>("Orange");
  const [focus, setFocus] = useState(1);
  const [zoom, setZoom] = useState(1.4);
  const [showName, setShowName] = useState(false);
  const [logoWhite, setLogoWhite] = useState(true);
  const [note, setNote] = useState("");
  const [images, setImages] = useState<{ photo: ImageBitmap | null; logo: ImageBitmap | null }>({ photo: null, logo: null });
  const [font, setFont] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void priceList().then((r) => {
      if (!r.ok) return setError(r.error);
      setData(r.data!);
      const first = r.data!.services[0];
      if (first) {
        setServiceSlug(first.slug);
        setNote(first.description ?? "");
      }
    });
    void adPhotoChoices().then((r) => {
      if (!r.ok) return;
      const all = r.data!.flatMap((a) => a.photos);
      setPhotos(all);
      setPhotoId(all[0]?.id ?? null);
    });
    const family = fontFamily();
    void Promise.all([400, 500, 600, 700, 800].map((w) => document.fonts.load(`${w} 40px ${family}`)))
      .catch(() => {})
      .then(() => setFont(family));
  }, []);

  const service = data?.services.find((s) => s.slug === serviceSlug) ?? null;
  const photo = photos.find((p) => p.id === photoId) ?? null;

  useEffect(() => {
    let live = true;
    void Promise.all([bitmap(photo?.largeUrl ?? null), bitmap(data?.logoUrl ?? null)]).then(([p, l]) => live && setImages({ photo: p, logo: l }));
    return () => {
      live = false;
    };
  }, [photo?.largeUrl, data?.logoUrl]);

  const spec: Spec | null = data && service && font ? { studioName: data.studioName, service, note, accent, focus, zoom, showName, logoWhite, font } : null;

  useEffect(() => {
    if (spec && preview.current) draw(preview.current, 1080, spec, images.photo, images.logo);
  });

  async function save(width: number, label: string) {
    if (!spec || !data) return;
    setSaving(label);
    // Let the button show it's working before the big drawing holds the page.
    await new Promise((r) => setTimeout(r, 30));
    try {
      const canvas = document.createElement("canvas");
      draw(canvas, width, spec, images.photo, images.logo);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.95));
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error("too big");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${data.studioName} - ${spec.service.name} price list ${label}.jpg`.replace(/[\\/:*?"<>|]/g, "");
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
    <FormSheet open onClose={onClose} title="Price list flyer" size="lg">
      {error ? <p className="text-sm text-error-600">{error}</p> : null}
      {data && !data.services.length ? <p className="text-sm text-muted">Add a service with packages and prices first; the flyer is made from them.</p> : null}
      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="mx-auto w-full max-w-md">
          {spec ? (
            <canvas ref={preview} className="aspect-[4/5] w-full rounded-xl shadow-theme-lg" />
          ) : (
            <div className="aspect-[4/5] w-full animate-pulse rounded-xl bg-gray-100 dark:bg-white/5" />
          )}
        </div>
        <div className="space-y-4">
          <Field label="Service">
            <Select
              value={serviceSlug}
              onChange={(e) => {
                setServiceSlug(e.target.value);
                setNote(data?.services.find((s) => s.slug === e.target.value)?.description ?? "");
              }}
            >
              {(data?.services ?? []).map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name} ({s.packages.length} package{s.packages.length === 1 ? "" : "s"})
                </option>
              ))}
            </Select>
          </Field>
          {service && service.packages.length > 3 ? <p className="-mt-2 text-xs text-muted">The first 3 packages show.</p> : null}
          <div>
            <p className="mb-2 text-xs font-medium text-muted">Photo</p>
            <div className="grid max-h-40 grid-cols-5 gap-1.5 overflow-y-auto">
              {photos.map((p) => (
                <button key={p.id} type="button" onClick={() => setPhotoId(p.id)} className={`aspect-square overflow-hidden rounded-lg ring-offset-2 ring-offset-surface ${photoId === p.id ? "ring-3 ring-brand-500" : "hover:opacity-80"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a signed link to the business's photo */}
                  <img src={p.thumbUrl} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Photo across" hint="Put the person on the right.">
              <input type="range" min={0} max={1} step={0.01} value={focus} onChange={(e) => setFocus(Number(e.target.value))} className="w-full accent-brand-500" />
            </Field>
            <Field label="Photo size">
              <input type="range" min={1} max={2} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full accent-brand-500" />
            </Field>
          </div>
          {data?.logoUrl ? (
            <div>
              <p className="mb-2 text-xs font-medium text-muted">Logo</p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    [true, "White"],
                    [false, "Original colours"],
                  ] as const
                ).map(([white, label]) => (
                  <button key={label} type="button" onClick={() => setLogoWhite(white)} className={`min-h-10 rounded-xl border text-sm font-medium ${logoWhite === white ? "border-brand-500 bg-brand-25 text-brand-700 dark:bg-brand-500/10" : "border-border"}`}>
                    {label}
                  </button>
                ))}
              </div>
              <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} />
                Show the name beside the logo
              </label>
              <p className="text-xs text-muted">Sharpest with a large PNG logo on a see-through background.</p>
            </div>
          ) : null}
          <div>
            <p className="mb-2 text-xs font-medium text-muted">Colour</p>
            <div className="flex gap-2">
              {(Object.keys(ACCENTS) as Accent[]).map((a) => (
                <button
                  key={a}
                  type="button"
                  aria-label={a}
                  title={a}
                  onClick={() => setAccent(a)}
                  className={`size-9 rounded-full border border-border ${accent === a ? "ring-2 ring-brand-500 ring-offset-2 ring-offset-surface" : ""}`}
                  style={{ background: `linear-gradient(135deg, ${ACCENTS[a][0]}, ${ACCENTS[a][1]})` }}
                />
              ))}
            </div>
          </div>
          <Field label="Note at the bottom">
            <TextArea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={220} placeholder="Each package can be made just for you. Message us to book your date." />
          </Field>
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
            <p className="text-xs text-muted">8K is 7680 × 9600, for print. The words and shapes are sharp at any size; the photo is as sharp as the one you uploaded.</p>
          </div>
        </div>
      </div>
    </FormSheet>
  );
}
