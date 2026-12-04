"use client";

// Factory → Managed ads & leads: the Aming team starts an ad for a managed
// business (packages/lib/managed). The ad runs from Aming's Page and is paid
// from the business's Aming card, exactly as the business's own ad would be.
// One screen, not the business's three-step wizard: the team knows the fields.

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { AD_BUTTONS, adPrice, type AdButton, type AdInterest, type AdPlace } from "@repo/lib/ads/core";
import { businessAdSetup, businessFlyerAlbum, businessFlyerPhotos, businessPriceList, confirmFlyerUpload, createBusinessLinkAd, findAdInterests, findAdPlaces, startBusinessAd, startFlyerUpload } from "@repo/lib/managed/actions";
import { PriceListDesigner, type FlyerForAd, type FlyerSource } from "@repo/ui/ads/PriceListDesigner";
import { Button, buttonClass } from "@repo/ui/Button";
import { Field, Select, TextArea, TextInput } from "@repo/ui/Field";
import { FormSheet } from "@repo/ui/FormSheet";
import { Close, Copy, FileText, LinkOut } from "@repo/ui/social/editor/icons";
import { toast } from "@repo/ui/Toaster";

type Album = { albumId: string; title: string; photos: { id: string; thumbUrl: string }[] };
type Setup = { albums: Album[]; services: { slug: string; name: string }[]; feePercent: number; minDaily: number; pageName: string | null; practice: boolean; balance: number | null; pro: boolean };

const ugx = (n: number) => `UGX ${Math.round(n).toLocaleString("en-UG")}`;

export function NewAdButton({ tenantId }: { tenantId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>New ad</Button>
      {open ? <NewAd tenantId={tenantId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function NewLinkAdButton({ tenantId }: { tenantId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <LinkOut className="size-4" /> Share link
      </Button>
      {open ? <NewLinkAd tenantId={tenantId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function NewLinkAd({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [service, setService] = useState("");
  const [photo, setPhoto] = useState<{ albumId: string; id: string } | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [made, setMade] = useState<string | null>(null);

  useEffect(() => {
    void businessAdSetup(tenantId).then((r) => (r.ok ? setSetup(r.data!) : setError(r.error)));
  }, [tenantId]);

  function submit() {
    setError(null);
    if (!photo || !title.trim() || !body.trim()) return setError("Pick a photo and write the headline and text.");
    setPending(true);
    void createBusinessLinkAd(tenantId, { serviceSlug: service || null, title, body, albumId: photo.albumId, photoId: photo.id }).then((r) => {
      setPending(false);
      if (!r.ok) return setError(r.error);
      setMade(r.data!.link);
      router.refresh();
    });
  }

  const copy = (text: string, label: string) => {
    void navigator.clipboard
      .writeText(text)
      .then(() => toast.success(`${label} copied`, { description: "Paste it wherever you like." }))
      .catch(() => toast.error("Couldn't copy", { description: text }));
  };

  if (made) {
    const leadsLink = `${made}?via=share`;
    return (
      <FormSheet open onClose={onClose} title="The link is ready">
        <div className="space-y-4">
          <p className="text-sm text-muted">Share it anywhere — TikTok, the business&apos;s bio, a status. Whoever taps it lands in a chat with the page and becomes a lead here.</p>
          <div>
            <p className="mb-1 text-xs font-medium text-muted">Ad link</p>
            <div className="flex items-center gap-2 rounded-xl border border-border bg-background p-3">
              <span className="min-w-0 flex-1 truncate text-sm tnum">{made}</span>
              <Button size="sm" onClick={() => copy(made, "Ad link")}><Copy className="size-4" /> Copy</Button>
            </div>
          </div>
          {setup?.pro ? (
            <div>
              <p className="mb-1 text-xs font-medium text-muted">Leads link <span className="font-normal">— for WhatsApp status, bios, anywhere off Meta</span></p>
              <div className="flex items-center gap-2 rounded-xl border border-border bg-background p-3">
                <span className="min-w-0 flex-1 truncate text-sm tnum">{leadsLink}</span>
                <Button size="sm" onClick={() => copy(leadsLink, "Leads link")}><Copy className="size-4" /> Copy</Button>
              </div>
            </div>
          ) : (
            <p className="rounded-xl bg-background px-3 py-2 text-xs text-muted">A separate <span className="font-medium">Leads link</span> for WhatsApp status and bios (external leads) comes with Pro.</p>
          )}
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <a href={made} target="_blank" rel="noreferrer" className={buttonClass("secondary")}><LinkOut className="size-4" /> Open</a>
            <Button onClick={onClose}>Done</Button>
          </div>
        </div>
      </FormSheet>
    );
  }

  return (
    <FormSheet open onClose={onClose} title="A link to promote anywhere" size="lg">
      <div className="space-y-4">
        <p className="rounded-xl bg-brand-50 px-3 py-2 text-xs text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">
          A link the team shares — on TikTok, the business&apos;s bio or a status. Whoever taps it lands in a chat with the page and becomes a lead here. No budget, and nothing goes to Facebook.
        </p>
        <Field label="It leads to">
          <Select value={service} onChange={(e) => setService(e.target.value)}>
            <option value="">The business&apos;s page</option>
            {(setup?.services ?? []).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
          </Select>
        </Field>
        <div>
          <p className="mb-2 text-xs font-medium text-muted">Photo</p>
          {!setup ? (
            <div className="h-24 animate-pulse rounded-xl bg-gray-100 dark:bg-white/5" />
          ) : !setup.albums.length ? (
            <p className="text-sm text-muted">The business has no photos in a public album or service gallery yet.</p>
          ) : (
            <div className="max-h-56 space-y-3 overflow-y-auto pr-1">
              {setup.albums.map((a) => (
                <div key={a.albumId}>
                  <p className="mb-1 text-xs text-muted">{a.title}</p>
                  <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-7">
                    {a.photos.map((p) => (
                      <button key={p.id} type="button" onClick={() => setPhoto({ albumId: a.albumId, id: p.id })} className={`aspect-square overflow-hidden rounded-lg ${photo?.id === p.id ? "ring-3 ring-brand-500 ring-offset-2 ring-offset-surface" : "hover:opacity-80"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- a signed link to the business's photo */}
                        <img src={p.thumbUrl} alt="" className="size-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <Field label="Headline" hint={`${title.length}/40 is best`}>
          <TextInput value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Book your wedding shoot for December" />
        </Field>
        <Field label="Text">
          <TextArea value={body} maxLength={1000} rows={3} onChange={(e) => setBody(e.target.value)} placeholder="Beautiful photos that last forever. Message us to check your date." />
        </Field>
        {error ? <p className="text-sm text-error-600">{error}</p> : null}
        <div className="flex justify-end border-t border-border pt-3">
          <Button loading={pending} disabled={!setup} onClick={submit}>Make the link</Button>
        </div>
      </div>
    </FormSheet>
  );
}

function NewAd({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [service, setService] = useState("");
  const [photo, setPhoto] = useState<{ albumId: string; id: string } | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [button, setButton] = useState<AdButton>("BOOK_NOW");
  const [places, setPlaces] = useState<AdPlace[]>([]);
  const [interests, setInterests] = useState<AdInterest[]>([]);
  const [ageMin, setAgeMin] = useState(21);
  const [ageMax, setAgeMax] = useState(45);
  const [gender, setGender] = useState<"all" | "male" | "female">("all");
  const [daily, setDaily] = useState(15000);
  const [days, setDays] = useState(7);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [template, setTemplate] = useState(false);

  // The flyer template, built from and saved to this business (packages/lib/managed).
  const flyerSource = useMemo<FlyerSource>(
    () => ({
      priceList: () => businessPriceList(tenantId),
      photoChoices: () => businessFlyerPhotos(tenantId),
      flyerAlbum: () => businessFlyerAlbum(tenantId),
      startUpload: (input) => startFlyerUpload(tenantId, input),
      confirmUpload: (input) => confirmFlyerUpload(tenantId, input),
    }),
    [tenantId],
  );

  function useFlyer(flyer: FlyerForAd) {
    setSetup((s) => (s ? { ...s, albums: [{ albumId: flyer.albumId, title: "Flyer", photos: [{ id: flyer.id, thumbUrl: flyer.url }] }, ...s.albums] } : s));
    setPhoto({ albumId: flyer.albumId, id: flyer.id });
    if (flyer.serviceSlug) setService(flyer.serviceSlug);
    setTemplate(false);
    toast.success("Flyer ready", { description: "It's chosen as the ad's photo." });
  }

  useEffect(() => {
    void businessAdSetup(tenantId).then((r) => {
      if (!r.ok) return setError(r.error);
      setSetup(r.data!);
      setDaily(Math.max(r.data!.minDaily, 15000));
    });
  }, [tenantId]);

  const price = setup ? adPrice(daily, days, setup.feePercent) : null;
  const short = !!setup && !setup.practice && setup.balance !== null && !!price && setup.balance < price.total;

  function submit() {
    setError(null);
    if (!photo || !title.trim() || !body.trim()) return setError("Pick a photo and write the headline and text.");
    if (!places.length) return setError("Pick at least one town.");
    if (setup && daily < setup.minDaily) return setError(`The smallest daily budget is ${ugx(setup.minDaily)}.`);
    if (short) return setError(`There isn't ${ugx(price!.total)} on the business's Aming card. Top it up first.`);
    setPending(true);
    void startBusinessAd(tenantId, { serviceSlug: service || null, title, body, albumId: photo.albumId, photoId: photo.id, places, ageMin, ageMax, gender, interests, dailyBudget: daily, days, button }).then((r) => {
      setPending(false);
      if (!r.ok) return setError(r.error);
      toast.success(setup?.practice ? "Practice ad started." : "Ad sent to Meta.");
      router.refresh();
      onClose();
    });
  }

  return (
    <>
    <FormSheet open onClose={onClose} title="New ad for the business" size="lg">
      <div className="space-y-4">
        {setup?.practice ? <p className="rounded-xl bg-warning-50 px-3 py-2 text-xs text-warning-700 dark:bg-warning-500/10">Aming&apos;s ad account isn&apos;t connected — this is a practice ad. Nothing goes to Meta and no money moves.</p> : null}

        <Field label="It leads to">
          <Select value={service} onChange={(e) => setService(e.target.value)}>
            <option value="">The business&apos;s page</option>
            {(setup?.services ?? []).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
          </Select>
        </Field>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted">Photo</p>
            <Button type="button" size="sm" variant="secondary" onClick={() => setTemplate(true)}>
              <FileText className="size-4" /> Use a template
            </Button>
          </div>
          {!setup ? (
            <div className="h-24 animate-pulse rounded-xl bg-gray-100 dark:bg-white/5" />
          ) : !setup.albums.length ? (
            <p className="text-sm text-muted">The business has no photos in a public album or service gallery yet.</p>
          ) : (
            <div className="max-h-56 space-y-3 overflow-y-auto pr-1">
              {setup.albums.map((a) => (
                <div key={a.albumId}>
                  <p className="mb-1 text-xs text-muted">{a.title}</p>
                  <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-7">
                    {a.photos.map((p) => (
                      <button key={p.id} type="button" onClick={() => setPhoto({ albumId: a.albumId, id: p.id })} className={`aspect-square overflow-hidden rounded-lg ${photo?.id === p.id ? "ring-3 ring-brand-500 ring-offset-2 ring-offset-surface" : "hover:opacity-80"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- a signed link to the business's photo */}
                        <img src={p.thumbUrl} alt="" className="size-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <Field label="Headline" hint={`${title.length}/40 is best`}>
          <TextInput value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Book your wedding shoot for December" />
        </Field>
        <Field label="Text">
          <TextArea value={body} maxLength={1000} rows={3} onChange={(e) => setBody(e.target.value)} placeholder="Beautiful photos that last forever. Message us to check your date." />
        </Field>

        <div>
          <p className="mb-2 text-xs font-medium text-muted">Button on the ad</p>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(AD_BUTTONS) as AdButton[]).map((b) => (
              <button key={b} type="button" onClick={() => setButton(b)} className={`min-h-10 rounded-xl border text-sm font-semibold ${button === b ? "border-brand-500 bg-brand-25 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300" : "border-border bg-surface hover:bg-background"}`}>
                {AD_BUTTONS[b]}
              </button>
            ))}
          </div>
        </div>

        <Picker<AdPlace> label="Where (about 20 km around each town)" placeholder="Kampala, Entebbe, Uganda…" picked={places} setPicked={setPlaces} search={findAdPlaces} keyOf={(p) => p.key} nameOf={(p) => p.name} />

        <div className="grid grid-cols-3 gap-3">
          <Field label="Age from"><TextInput type="number" min={13} max={65} value={ageMin} onChange={(e) => setAgeMin(Number(e.target.value))} /></Field>
          <Field label="Age to"><TextInput type="number" min={13} max={65} value={ageMax} onChange={(e) => setAgeMax(Number(e.target.value))} /></Field>
          <Field label="Who">
            <Select value={gender} onChange={(e) => setGender(e.target.value as "all" | "male" | "female")}>
              <option value="all">Everyone</option>
              <option value="female">Women</option>
              <option value="male">Men</option>
            </Select>
          </Field>
        </div>

        <Picker<AdInterest> label="Interested in (optional)" placeholder="Weddings, engagement, parenting…" picked={interests} setPicked={setInterests} search={findAdInterests} keyOf={(i) => i.id} nameOf={(i) => i.name} />

        <div className="grid grid-cols-2 gap-3">
          <Field label="Budget a day (UGX)"><TextInput type="number" min={setup?.minDaily ?? 1000} step={1000} value={daily} onChange={(e) => setDaily(Number(e.target.value))} /></Field>
          <Field label="For how many days"><TextInput type="number" min={1} max={60} value={days} onChange={(e) => setDays(Number(e.target.value))} /></Field>
        </div>

        {error ? <p className="text-sm text-error-600">{error}</p> : null}
        <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
          <p className="text-sm text-muted">{setup?.practice ? "Practice ad" : price ? `Costs ${ugx(price.total)} (budget ${ugx(price.budget)} + fee ${ugx(price.fee)})` : ""}{setup?.balance !== null && setup ? ` · card ${ugx(setup.balance)}` : ""}</p>
          <Button loading={pending} disabled={!setup} onClick={submit}>{setup?.practice ? "Start practice ad" : price ? `Start · ${ugx(price.total)}` : "Start"}</Button>
        </div>
      </div>
    </FormSheet>
    {template ? (
      <FormSheet open onClose={() => setTemplate(false)} title="Price list flyer" size="lg">
        <PriceListDesigner source={flyerSource} onUseAsAd={useFlyer} />
      </FormSheet>
    ) : null}
    </>
  );
}

function Picker<T>({ label, placeholder, picked, setPicked, search, keyOf, nameOf }: { label: string; placeholder: string; picked: T[]; setPicked: (v: T[]) => void; search: (q: string) => Promise<{ ok: true; data?: T[] } | { ok: false; error: string }>; keyOf: (t: T) => string; nameOf: (t: T) => string }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<T[]>([]);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    window.clearTimeout(timer.current);
    if (q.trim().length < 2) return;
    timer.current = window.setTimeout(() => void search(q).then((r) => setFound(r.ok ? (r.data ?? []) : [])), 350);
    return () => window.clearTimeout(timer.current);
  }, [q, search]);
  const shown = q.trim().length < 2 ? [] : found;
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-muted">{label}</p>
      {picked.length ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {picked.map((p) => (
            <button key={keyOf(p)} type="button" onClick={() => setPicked(picked.filter((x) => keyOf(x) !== keyOf(p)))} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
              {nameOf(p).split(",")[0]} <Close className="size-3" />
            </button>
          ))}
        </div>
      ) : null}
      <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={label} />
      {shown.length ? (
        <ul className="mt-1 max-h-44 overflow-y-auto rounded-xl border border-border bg-surface">
          {shown.map((t) => (
            <li key={keyOf(t)}>
              <button type="button" onClick={() => { if (!picked.some((p) => keyOf(p) === keyOf(t))) setPicked([...picked, t].slice(0, 10)); setQ(""); }} className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-white/5">
                {nameOf(t)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
