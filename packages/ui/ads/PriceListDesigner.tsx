"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@repo/ui/Button";
import { Field, Select, TextArea } from "@repo/ui/Field";
import { FormSheet } from "@repo/ui/FormSheet";
import { Download, Megaphone } from "@repo/ui/social/editor/icons";
import { toast } from "@repo/ui/Toaster";
import { adFlyerAlbum, adPhotoChoices, priceList } from "@repo/lib/ads/actions";
import { confirmPhotoUpload, startPhotoUpload } from "@repo/lib/photos/actions";
import { putSigned, resizeForUpload } from "../photos/browser";
import type { PriceListData } from "@repo/lib/ads/server";

import { ACCENTS, H, W, draw, logoIsSymbol, type Accent, type Spec } from "./flyer";

/**
 * A price-list flyer for one service (owner, 2026-12-01, from a flyer they liked): the business's
 * photo full bleed with the subject on the right, a dark wash on the left, its logo and name, up
 * to three packages as coloured tabs with what each includes and a big price, and a note at the
 * bottom. Drawn in the browser at any size from one 1080 × 1350 layout: 8K (7680 × 9600) to
 * download and print, 1080 × 1350 for a Facebook / Instagram ad. A flyer is made from every photo on
 * the service's page to pick the best (owner, 2026-12-01), then downloaded or used as an ad.
 */

type Photo = { id: string; thumbUrl: string; largeUrl: string };
/** A flyer saved into the business's "Ad flyers" album, for the new-ad form. */
export type FlyerForAd = { albumId: string; id: string; url: string; serviceSlug: string };

/**
 * Where the flyer's data comes from and where it's saved. The business's own
 * Social area uses its session (the default below); the Aming team's factory
 * side passes tenant-scoped versions so it can make a flyer for any business
 * it manages (packages/lib/managed).
 */
export type FlyerSource = {
  priceList: typeof priceList;
  photoChoices: typeof adPhotoChoices;
  flyerAlbum: typeof adFlyerAlbum;
  startUpload: typeof startPhotoUpload;
  confirmUpload: typeof confirmPhotoUpload;
};

export const OWN_BUSINESS: FlyerSource = { priceList, photoChoices: adPhotoChoices, flyerAlbum: adFlyerAlbum, startUpload: startPhotoUpload, confirmUpload: confirmPhotoUpload };

const DEFAULT_NOTE = "Each package can be made just for you. Message us to book your date.";

async function bitmap(url: string | null): Promise<ImageBitmap | null> {
  if (!url) return null;
  try {
    // The signed link as it is (adding ?read=1 breaks its signature: 403), straight from the network.
    const res = await fetch(url, { cache: "no-store" });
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

/** The flyer as it would be for this business (its first service with a photo), for the templates page. */
export function PriceListPreview({ source = OWN_BUSINESS }: { source?: FlyerSource }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "drawn" | "none">("loading");
  useEffect(() => {
    let live = true;
    void (async () => {
      const r = await source.priceList();
      const service = r.ok ? (r.data!.services.find((s) => s.photos.length) ?? r.data!.services[0]) : null;
      if (!r.ok || !service) return live && setState("none");
      const family = fontFamily();
      await Promise.all([300, 400, 600, 700, 800].map((w) => document.fonts.load(`${w} 40px ${family}`))).catch(() => {});
      const [photo, logo] = await Promise.all([bitmap(service.photos[0]?.thumbUrl ?? null), bitmap(r.data!.logoUrl)]);
      if (!live || !ref.current) return;
      const spec: Spec = { studioName: r.data!.studioName, service, note: service.description || DEFAULT_NOTE, accent: "Orange", focus: 1, zoom: 1.4, showName: logo ? logoIsSymbol(logo) : true, font: family };
      draw(ref.current, 480, spec, photo, logo);
      setState("drawn");
    })();
    return () => {
      live = false;
    };
  }, [source]);
  return (
    <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#1c0b04]">
      <canvas ref={ref} className={`block size-full ${state === "drawn" ? "" : "invisible"}`} />
      {state === "loading" ? <div className="absolute inset-0 animate-pulse bg-white/5" /> : null}
      {state === "none" ? <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/70">Add a service with packages to see yours</p> : null}
    </div>
  );
}

/** One photo's flyer, small, to pick from. */
function MiniFlyer({ spec, photo, logo, chosen, onPick }: { spec: Spec; photo: Photo; logo: ImageBitmap | null; chosen: boolean; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [pic, setPic] = useState<ImageBitmap | null>(null);
  useEffect(() => {
    let live = true;
    void bitmap(photo.thumbUrl).then((b) => live && setPic(b));
    return () => {
      live = false;
    };
  }, [photo.thumbUrl]);
  useEffect(() => {
    if (pic && ref.current) draw(ref.current, 300, spec, pic, logo);
  });
  return (
    <button type="button" onClick={onPick} aria-label="Use this flyer" className={`overflow-hidden rounded-lg ring-offset-2 ring-offset-surface ${chosen ? "ring-3 ring-brand-500" : "hover:opacity-80"}`}>
      {pic ? <canvas ref={ref} className="block aspect-[4/5] w-full" /> : <div className="aspect-[4/5] w-full animate-pulse bg-gray-100 dark:bg-white/5" />}
    </button>
  );
}

export function PriceListDesigner({ onClose, onUseAsAd, source = OWN_BUSINESS }: { onClose: () => void; onUseAsAd?: (flyer: FlyerForAd) => void; source?: FlyerSource }) {
  const preview = useRef<HTMLCanvasElement>(null);
  const nameChosen = useRef(false);
  const [data, setData] = useState<PriceListData | null>(null);
  const [albumPhotos, setAlbumPhotos] = useState<Photo[]>([]);
  const [serviceSlug, setServiceSlug] = useState("");
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [accent, setAccent] = useState<Accent>("Orange");
  const [focus, setFocus] = useState(1);
  const [zoom, setZoom] = useState(1.4);
  const [showName, setShowName] = useState(false);
  const [note, setNote] = useState("");
  const [images, setImages] = useState<{ photo: ImageBitmap | null; logo: ImageBitmap | null }>({ photo: null, logo: null });
  const [font, setFont] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void source.priceList().then((r) => {
      if (!r.ok) return setError(r.error);
      setData(r.data!);
      const first = r.data!.services[0];
      if (first) {
        setServiceSlug(first.slug);
        setNote(first.description || DEFAULT_NOTE);
        setPhotoId(first.photos[0]?.id ?? null);
      }
    });
    // For a service with no photos on its page: the business's albums.
    void source.photoChoices().then((r) => r.ok && setAlbumPhotos(r.data!.flatMap((a) => a.photos)));
    const family = fontFamily();
    void Promise.all([300, 400, 500, 600, 700, 800].map((w) => document.fonts.load(`${w} 40px ${family}`)))
      .catch(() => {})
      .then(() => setFont(family));
  }, [source]);

  const service = data?.services.find((s) => s.slug === serviceSlug) ?? null;
  const photos = service?.photos.length ? service.photos : albumPhotos;
  const photo = photos.find((p) => p.id === photoId) ?? photos[0] ?? null;

  useEffect(() => {
    let live = true;
    void Promise.all([bitmap(photo?.largeUrl ?? null), bitmap(data?.logoUrl ?? null)]).then(([p, l]) => {
      if (!live) return;
      setImages({ photo: p, logo: l });
      // The name beside a logo that's only a symbol; not beside one that already says it.
      if (l && !nameChosen.current) {
        nameChosen.current = true;
        setShowName(logoIsSymbol(l));
      }
    });
    return () => {
      live = false;
    };
  }, [photo?.largeUrl, data?.logoUrl]);

  const spec: Spec | null = data && service && font ? { studioName: data.studioName, service, note, accent, focus, zoom, showName, font } : null;

  useEffect(() => {
    if (spec && preview.current) draw(preview.current, 1080, spec, images.photo, images.logo);
  });

  async function useAsAd() {
    if (!spec || !onUseAsAd) return;
    setSaving("ad");
    try {
      const canvas = document.createElement("canvas");
      draw(canvas, 1080, spec, images.photo, images.logo);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.92));
      if (!blob) throw new Error("This device couldn't make the flyer.");
      const r = await resizeForUpload(new File([blob], "flyer.jpg", { type: "image/jpeg" }));
      const album = await source.flyerAlbum();
      if (!album.ok) throw new Error(album.error);
      const start = await source.startUpload({ albumId: album.data!, files: [{ largeBytes: r.large.size, thumbBytes: r.thumb.size }] });
      if (!start.ok) throw new Error(start.error);
      const ticket = start.data![0]!;
      await Promise.all([putSigned(ticket.largeUrl, r.large, () => {}), putSigned(ticket.thumbUrl, r.thumb, () => {})]);
      const done = await source.confirmUpload({ albumId: album.data!, photoId: ticket.photoId, width: r.width, height: r.height, caption: `${spec.service.name} price list` });
      if (!done.ok) throw new Error(done.error);
      const url = await new Promise<string>((res) => {
        const read = new FileReader();
        read.onload = () => res(String(read.result));
        read.readAsDataURL(r.thumb);
      });
      onUseAsAd({ albumId: album.data!, id: ticket.photoId, url, serviceSlug });
    } catch (e) {
      toast.error("The flyer couldn't be saved for the ad", { description: e instanceof Error ? e.message : "Try again." });
      setSaving(null);
    }
  }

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
                const next = data?.services.find((s) => s.slug === e.target.value);
                setServiceSlug(e.target.value);
                setNote(next?.description || DEFAULT_NOTE);
                setPhotoId(next?.photos[0]?.id ?? null);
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
            {onUseAsAd ? (
              <Button variant="secondary" disabled={!spec || !!saving} loading={saving === "ad"} onClick={useAsAd}>
                <Megaphone className="size-4" /> Use as ad
              </Button>
            ) : null}
            <p className="text-xs text-muted">8K is 7680 × 9600, for print. The words and shapes are sharp at any size; the photo is as sharp as the one you uploaded.</p>
          </div>
        </div>
      </div>
      {spec && photos.length ? (
        <div className="mt-6">
          <p className="mb-2 text-sm font-semibold">
            Pick one <span className="font-normal text-muted">· {photos.length} flyer{photos.length === 1 ? "" : "s"}</span>
          </p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {photos.map((p) => (
              <MiniFlyer key={p.id} spec={spec} photo={p} logo={images.logo} chosen={photo?.id === p.id} onPick={() => setPhotoId(p.id)} />
            ))}
          </div>
        </div>
      ) : null}
    </FormSheet>
  );
}
