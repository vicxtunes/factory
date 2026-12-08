"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Button, buttonClass } from "@repo/ui/Button";
import { FormSheet } from "@repo/ui/FormSheet";
import { Beaker, Calendar, FileText, Sparkle, Close, Copy, LinkOut, Megaphone, Pause, Play, Plus, Stop } from "@repo/ui/social/editor/icons";
import { StatusGlowBadge } from "@repo/ui/StatusGlowBadge";
import { Field, Select, TextArea, TextInput } from "@repo/ui/Field";
import { StepForm } from "@repo/ui/StepForm";
import { useSteps } from "@repo/ui/Stepper";
import { toast } from "@repo/ui/Toaster";
import { MobileMoneyPay } from "@repo/ui/wallet/MobileMoneyPay";
import Link from "next/link";

import { FLYER_KEY } from "./AdTemplates";
import type { FlyerForAd } from "./PriceListDesigner";
import { payAdWithMobileMoney } from "@repo/lib/wallet/actions";
import { adPhotoChoices, adServices, createLinkAd, findInterests, findPlaces, myAds, pauseAd, startAd, stopAd, writeAdText } from "@repo/lib/ads/actions";
import { AD_BUTTONS, AD_STATUS_LABEL, adPrice, isLive, type AdButton, type AdInterest, type AdPlace, type AdStatus, type StudioAd } from "@repo/lib/ads/core";
import type { ProductionStatus } from "@repo/lib/types";

// My Business → Social Media → Ads (packages/lib/ads): what each ad cost and
// brought (people reached, taps, people who wrote, bookings), and a new ad in
// three steps with a preview of how it shows on Facebook / Instagram.

const ugx = (n: number) => `UGX ${Math.round(n).toLocaleString("en-UG")}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Kampala" });

/** Each status as the app's glowing badge: running green, in review violet, paused grey, stopped/rejected red. */
const BADGE: Record<AdStatus, { status: ProductionStatus; late: boolean }> = {
  awaiting_payment: { status: "not_started", late: false },
  starting: { status: "quality_check", late: false },
  in_review: { status: "quality_check", late: false },
  running: { status: "ready_for_pickup", late: false },
  paused: { status: "not_started", late: false },
  ended: { status: "completed", late: false },
  stopped: { status: "completed", late: true },
  rejected: { status: "completed", late: true },
  failed: { status: "completed", late: true },
};

type Info = { ads: StudioAd[]; canStart: boolean; balance: number | null; feePercent: number; minDaily: number; pageName: string | null; practice: boolean; pro: boolean };

/** The ad's self-share "Leads link" (same ad, external traffic off Meta: WhatsApp, a bio). */
const leadsLinkOf = (adLink: string) => `${adLink}?via=share`;

/** Copy text to the clipboard with a toast. */
async function copyToClipboard(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied`, { description: "Paste it wherever you like." });
  } catch {
    toast.error("Couldn't copy", { description: text });
  }
}

export function StudioAds({ initial }: { initial: Info }) {
  const [info, setInfo] = useState<Info | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [linking, setLinking] = useState(false);
  const [flyer, setFlyer] = useState<FlyerForAd | null>(null);
  const [filter, setFilter] = useState<"all" | "live" | "ended">("all");

  // A flyer from Ads templates → Use as ad: New ad opens with it chosen.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("new")) return;
    window.history.replaceState(null, "", window.location.pathname);
    let made: FlyerForAd | null = null;
    try {
      made = JSON.parse(sessionStorage.getItem(FLYER_KEY) ?? "null") as FlyerForAd | null;
      sessionStorage.removeItem(FLYER_KEY);
    } catch {
      // No storage: New ad opens and the flyer waits in the "Ad flyers" album.
    }
    if (!initial.canStart) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the hand-off from the templates page once, after load
    setFlyer(made);
    setCreating(true);
  }, [initial.canStart]);

  const load = useCallback(() => myAds().then((res) => (res.ok ? setInfo(res.data!) : setError(res.error))), []);

  if (error) return <p className="py-10 text-center text-sm text-muted">{error}</p>;
  const ads = info?.ads ?? [];
  const shown = ads.filter((a) => filter === "all" || (filter === "live") === isLive(a.status));
  const liveCount = ads.filter((a) => isLive(a.status)).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Ads</h1>
          <p className="text-sm text-muted">Facebook and Instagram</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/studio/social/templates" className={buttonClass("secondary")}>
            <FileText className="size-4" />
            Templates
          </Link>
          <Button variant="secondary" onClick={() => setLinking(true)}>
            <LinkOut className="size-4" />
            Share link
          </Button>
          {info?.canStart ? (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" />
              {info.practice ? "New practice ad" : "New ad"}
            </Button>
          ) : null}
        </div>
      </div>

      {info?.practice ? (
        <div className="flex items-center gap-3 rounded-xl border border-warning-200 bg-warning-25 px-4 py-2.5 text-sm dark:border-warning-500/30 dark:bg-warning-500/10">
          <Beaker className="size-4 shrink-0 text-warning-600" />
          <p className="min-w-0">
            <span className="font-semibold">Practice mode.</span> <span className="text-muted">Ads stay off Facebook and cost nothing. Open an ad&apos;s link and message your page to see the lead counted.</span>
          </p>
        </div>
      ) : null}

      <Summary ads={ads} live={liveCount} loading={!info} />

      {!info ? (
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-48 animate-pulse rounded-xl bg-gray-100 dark:bg-white/5" />
          ))}
        </div>
      ) : !ads.length ? (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-border px-4 py-12 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/15">
            <Megaphone className="size-6" />
          </span>
          <p className="mt-3 font-semibold">No ads yet</p>
          <p className="mt-1 text-sm text-muted">Your ads and what they bring show here.</p>
        </div>
      ) : (
        <section className="space-y-3">
          <div role="tablist" aria-label="Show ads" className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-sm">
            {(
              [
                ["all", "All", ads.length],
                ["live", "Live", liveCount],
                ["ended", "Ended", ads.length - liveCount],
              ] as const
            ).map(([key, label, n]) => (
              <button
                key={key}
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
                className={`min-h-9 rounded-md px-3 font-medium ${filter === key ? "bg-gray-100 text-gray-900 dark:bg-white/10 dark:text-white" : "text-muted hover:text-gray-900 dark:hover:text-white"}`}
              >
                {label} <span className="ml-1 text-xs text-muted tnum">{n}</span>
              </button>
            ))}
          </div>
          {shown.length ? (
            <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {shown.map((a) => (
                <AdCard key={a.id} ad={a} pro={info?.pro ?? false} onChanged={load} />
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted">{filter === "live" ? "No ads running now." : "No ended ads yet."}</p>
          )}
        </section>
      )}

      {creating && info ? (
        <NewAd
          info={info}
          flyer={flyer}
          onClose={() => {
            setCreating(false);
            setFlyer(null);
          }}
          onStarted={() => {
            setCreating(false);
            setFlyer(null);
            if (info.practice) toast.success("Practice ad started", { description: "Open its link, message your page, and watch the lead appear here." });
            else toast.success("Ad sent to Facebook", { description: "Meta reviews it, usually within a few hours. We'll tell you when it's live." });
            void load();
          }}
        />
      ) : null}

      {linking ? <LinkAd pro={info?.pro ?? false} onClose={() => setLinking(false)} onMade={() => void load()} /> : null}
    </div>
  );
}

/** Big amounts short enough for a figure: UGX 1.2M, UGX 45k. */
function ugxShort(n: number): string {
  const v = Math.round(n);
  if (v >= 1_000_000) return `UGX ${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1)}M`;
  if (v >= 10_000) return `UGX ${Math.round(v / 1000)}k`;
  return `UGX ${v.toLocaleString("en-UG")}`;
}

const num = (n: number) => n.toLocaleString("en-UG");
/** a as a share of b: "4.2%", or null when there's nothing to divide by. */
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(a / b < 0.1 ? 1 : 0)}%` : null);

/** All ads together: spend, the funnel (reached → taps → messages → booked) and its rates. */
function Summary({ ads, live, loading }: { ads: StudioAd[]; live: number; loading: boolean }) {
  const sum = (k: "spend" | "budget" | "reach" | "impressions" | "clicks" | "leads" | "booked") => ads.reduce((s, a) => s + (a.kind === "link" && k !== "leads" && k !== "booked" ? 0 : a[k]), 0);
  const [spent, budget, reach, views, taps, wrote, booked] = (["spend", "budget", "reach", "impressions", "clicks", "leads", "booked"] as const).map(sum);
  const cells: [string, string, string | null][] = [
    ["Spent", ugxShort(spent), budget ? `of ${ugxShort(budget)}` : null],
    ["Reached", num(reach), views ? `${num(views)} views` : null],
    ["Taps", num(taps), pct(taps, views) && `${pct(taps, views)} of views`],
    ["Messages", num(wrote), wrote ? `${ugxShort(spent / wrote)} each` : null],
    ["Booked", num(booked), pct(booked, wrote) && `${pct(booked, wrote)} of messages`],
    ["Live ads", num(live), `${num(ads.length)} in all`],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border shadow-theme-xs sm:grid-cols-3 lg:grid-cols-6">
      {cells.map(([label, value, sub]) => (
        <div key={label} className="bg-surface px-4 py-3">
          <dt className="text-[11px] font-medium tracking-wide text-muted uppercase">{label}</dt>
          <dd className="mt-1 text-xl font-semibold tnum">{loading ? "–" : value}</dd>
          <dd className="mt-0.5 h-4 truncate text-xs text-muted tnum">{loading ? null : sub}</dd>
        </div>
      ))}
    </dl>
  );
}

function AdCard({ ad, pro, onChanged }: { ad: StudioAd; pro: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const act = async (run: () => Promise<{ ok: boolean; error?: string }>, done: string, description?: string) => {
    setBusy(true);
    const res = await run();
    setBusy(false);
    if (toast.result(res, done, description ? { description } : undefined)) onChanged();
  };
  const live = isLive(ad.status);
  const linkAd = ad.kind === "link";
  const [now] = useState(() => Date.now());
  const daysLeft = Math.max(0, Math.ceil((new Date(ad.endsAt).getTime() - now) / 864e5));
  const figures: [string, string, string | null][] = linkAd
    ? [
        ["Messages", num(ad.leads), null],
        ["Booked", num(ad.booked), pct(ad.booked, ad.leads)],
        ["Paid", num(ad.paid), pct(ad.paid, ad.booked)],
      ]
    : [
        ["Reached", num(ad.reach), ad.impressions ? `${num(ad.impressions)} views` : null],
        ["Taps", num(ad.clicks), pct(ad.clicks, ad.impressions) && `${pct(ad.clicks, ad.impressions)} CTR`],
        ["Messages", num(ad.leads), ad.leads ? `${ugxShort(ad.spend / ad.leads)} each` : null],
        ["Booked", num(ad.booked), pct(ad.booked, ad.leads)],
      ];
  const used = ad.budget ? Math.min(100, (ad.spend / ad.budget) * 100) : 0;
  return (
    <li className="flex flex-col rounded-xl border border-border bg-surface shadow-theme-xs">
      <div className="flex gap-3 p-3.5">
        <div className="size-14 shrink-0 overflow-hidden rounded-lg bg-gray-100 dark:bg-white/5">
          {ad.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- a signed link to the business's photo
            <img src={ad.photoUrl} alt="" className="size-full object-cover" />
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate text-sm font-semibold" title={ad.title}>
              {ad.title}
            </p>
            <span className="shrink-0">
              <StatusGlowBadge status={BADGE[ad.status].status} isDelayed={BADGE[ad.status].late} label={AD_STATUS_LABEL[ad.status]} />
            </span>
          </div>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
            {linkAd || ad.practice ? <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-gray-700 uppercase dark:bg-white/10 dark:text-gray-300">{linkAd ? "Link" : "Practice"}</span> : null}
            {linkAd ? (
              <span className="truncate">Shared on TikTok, bios, statuses</span>
            ) : (
              <>
                <Calendar className="size-3.5 shrink-0" />
                <span className="shrink-0 tnum">
                  {day(ad.startsAt)} – {day(ad.endsAt)}
                </span>
                {ad.places.length ? (
                  <>
                    <span aria-hidden>·</span>
                    <span className="truncate">{ad.places.map((p) => p.name.split(",")[0]).join(", ")}</span>
                  </>
                ) : null}
              </>
            )}
          </p>
        </div>
      </div>

      <dl className={`grid ${linkAd ? "grid-cols-3" : "grid-cols-4"} gap-px border-y border-border bg-border`}>
        {figures.map(([label, value, sub]) => (
          <div key={label} className="min-w-0 bg-surface px-3 py-2.5">
            <dt className="text-[11px] text-muted">{label}</dt>
            <dd className="text-base font-semibold tnum">{value}</dd>
            <dd className="h-4 truncate text-[11px] text-muted tnum">{sub}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-1 flex-col gap-2.5 p-3.5">
        {linkAd ? null : (
          <div>
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="tnum">
                <span className="font-semibold">{ugx(ad.spend)}</span> <span className="text-muted">of {ugx(ad.budget)}</span>
              </span>
              <span className="text-muted tnum">{live ? `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left` : `${Math.round(used)}% used`}</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-white/10" role="progressbar" aria-label="Budget spent" aria-valuenow={Math.round(used)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-brand-500" style={{ width: `${used}%` }} />
            </div>
          </div>
        )}
        {ad.stopReason && !live ? <p className="text-xs text-muted">{ad.stopReason}</p> : null}
        {ad.refunded ? <p className="text-xs font-medium text-success-700 dark:text-success-500">{ugx(ad.refunded)} returned to your Aming card</p> : null}
        {live ? (
          <div className="mt-auto flex flex-wrap items-center gap-1.5">
            {linkAd ? (
              <>
                <Button variant="secondary" size="sm" onClick={() => copyToClipboard(ad.link, "Ad link")}>
                  <Copy className="size-3.5" />
                  {pro ? "Ad link" : "Copy link"}
                </Button>
                {pro ? (
                  <Button variant="secondary" size="sm" onClick={() => copyToClipboard(leadsLinkOf(ad.link), "Leads link")}>
                    <Copy className="size-3.5" />
                    Leads link
                  </Button>
                ) : null}
                <a href={ad.link} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}>
                  <LinkOut className="size-3.5" />
                  Open
                </a>
              </>
            ) : ad.practice ? (
              <a href={ad.link} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
                <LinkOut className="size-3.5" />
                Open link
              </a>
            ) : null}
            {linkAd ? null : ad.status === "paused" ? (
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => act(() => pauseAd(ad.id, false), "Ad running again")}>
                <Play className="size-3.5" />
                Resume
              </Button>
            ) : ad.status === "running" || ad.status === "in_review" ? (
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => act(() => pauseAd(ad.id, true), "Ad paused", "It stops showing until you resume it.")}>
                <Pause className="size-3.5" />
                Pause
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" className="ml-auto text-error-600 hover:text-error-700" disabled={busy} onClick={() => act(() => stopAd(ad.id), linkAd ? "Link stopped" : "Ad stopped", ad.practice || linkAd ? undefined : "What isn't spent comes back to your Aming card in a few hours.")}>
              <Stop className="size-3.5" />
              Stop
            </Button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

// ── Share link (promote anywhere: TikTok, a bio, a status) ──────────────────

function LinkAd({ pro, onClose, onMade }: { pro: boolean; onClose: () => void; onMade: () => void }) {
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [services, setServices] = useState<{ slug: string; name: string }[]>([]);
  const [service, setService] = useState("");
  const [photo, setPhoto] = useState<{ albumId: string; id: string } | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [writing, setWriting] = useState(false);
  const [made, setMade] = useState<string | null>(null);

  useEffect(() => {
    void adPhotoChoices().then((r) => setAlbums(r.ok ? r.data! : []));
    void adServices().then((r) => (r.ok ? setServices(r.data!) : null));
  }, []);

  async function askAlexis() {
    setWriting(true);
    const res = await writeAdText([title, body].filter((x) => x.trim()).join("\n"), services.find((x) => x.slug === service)?.name ?? "");
    setWriting(false);
    if (!res.ok) return toast.error(res.error);
    setTitle(res.data!.title);
    setBody(res.data!.body);
    toast.success("Alexis wrote it", { description: "Change anything you like, or ask again for another." });
  }

  function submit() {
    setError(null);
    if (!photo || !title.trim() || !body.trim()) return setError("Pick a photo and write the headline and text.");
    setPending(true);
    void createLinkAd({ serviceSlug: service || null, title, body, albumId: photo.albumId, photoId: photo.id }).then((res) => {
      setPending(false);
      if (!res.ok) return setError(res.error);
      setMade(res.data!.link);
      onMade();
    });
  }

  // Made: show the link(s) to copy and share.
  if (made) {
    return (
      <FormSheet open onClose={onClose} title="Your link is ready">
        <div className="space-y-4">
          <p className="text-sm text-muted">Share it anywhere — TikTok, your bio, a status. Whoever taps it lands in a chat with your page and becomes a lead here.</p>
          <div>
            <p className="mb-1 text-xs font-medium text-muted">Ad link</p>
            <div className="flex items-center gap-2 rounded-xl border border-border bg-background p-3">
              <span className="min-w-0 flex-1 truncate text-sm tnum">{made}</span>
              <Button size="sm" onClick={() => copyToClipboard(made, "Ad link")}>
                <Copy className="size-4" /> Copy
              </Button>
            </div>
          </div>
          {pro ? (
            <div>
              <p className="mb-1 text-xs font-medium text-muted">Leads link <span className="font-normal">— for WhatsApp status, bios, anywhere off Meta</span></p>
              <div className="flex items-center gap-2 rounded-xl border border-border bg-background p-3">
                <span className="min-w-0 flex-1 truncate text-sm tnum">{leadsLinkOf(made)}</span>
                <Button size="sm" onClick={() => copyToClipboard(leadsLinkOf(made), "Leads link")}>
                  <Copy className="size-4" /> Copy
                </Button>
              </div>
            </div>
          ) : (
            <p className="rounded-xl bg-background px-3 py-2 text-xs text-muted">A separate <span className="font-medium">Leads link</span> for WhatsApp status and bios (tracked as external leads) comes with Pro.</p>
          )}
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <a href={made} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
              <LinkOut className="size-4" /> Open
            </a>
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
          A link you share yourself — on TikTok, your bio or a status. Whoever taps it lands in a chat with your page and becomes a lead here. No budget, and nothing goes to Facebook.
        </p>
        <Field label="It leads to">
          <Select value={service} onChange={(e) => setService(e.target.value)}>
            <option value="">My page</option>
            {services.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <div>
          <p className="mb-2 text-xs font-medium text-muted">Photo</p>
          {!albums ? (
            <div className="h-28 animate-pulse rounded-xl bg-gray-100 dark:bg-white/5" />
          ) : !albums.length ? (
            <p className="text-sm text-muted">Add photos to a public album or a service&apos;s gallery first.</p>
          ) : (
            <div className="max-h-56 space-y-3 overflow-y-auto pr-1" style={{ scrollbarWidth: "none" }}>
              {albums.map((a) => (
                <div key={a.albumId}>
                  <p className="mb-1 text-xs text-muted">{a.title}</p>
                  <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                    {a.photos.map((p) => (
                      <button key={p.id} type="button" onClick={() => setPhoto({ albumId: a.albumId, id: p.id })} className={`aspect-square overflow-hidden rounded-lg ring-offset-2 ring-offset-surface ${photo?.id === p.id ? "ring-3 ring-brand-500" : "hover:opacity-80"}`}>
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
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-50 px-3 py-2 dark:bg-brand-500/10">
          <p className="min-w-0 text-xs text-brand-800 dark:text-brand-200">{title || body ? "Alexis can improve what you wrote." : "Pick the service, or write a few words, and Alexis writes it."}</p>
          <Button size="sm" variant="secondary" loading={writing} disabled={writing || (!title.trim() && !body.trim() && !service)} onClick={askAlexis}>
            <Sparkle className="size-4" /> {title || body ? "Improve with Alexis" : "Write with Alexis"}
          </Button>
        </div>
        <Field label="Headline" hint={`${title.length}/40 is best`}>
          <TextInput value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Book your wedding shoot for December" />
        </Field>
        <Field label="Text">
          <TextArea value={body} maxLength={1000} rows={3} onChange={(e) => setBody(e.target.value)} placeholder="Beautiful photos that last forever. Message us to check your date." />
        </Field>
        {error ? <p className="text-sm text-error-600">{error}</p> : null}
        <div className="flex justify-end border-t border-border pt-3">
          <Button loading={pending} disabled={!albums} onClick={submit}>
            Make the link
          </Button>
        </div>
      </div>
    </FormSheet>
  );
}

// ── New ad ────────────────────────────────────────────────────────────────

type Album = { albumId: string; title: string; photos: { id: string; thumbUrl: string }[] };
const STEPS = ["Photo & words", "Who sees it", "Budget"] as const;

function NewAd({ info, flyer, onClose, onStarted }: { info: Info; flyer: FlyerForAd | null; onClose: () => void; onStarted: () => void }) {
  const steps = useSteps(STEPS.length, false);
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [services, setServices] = useState<{ slug: string; name: string }[]>([]);
  const [service, setService] = useState(flyer?.serviceSlug ?? "");
  const [photo, setPhoto] = useState<{ albumId: string; id: string; url: string } | null>(flyer);
  const [title, setTitle] = useState("");
  const [button, setButton] = useState<AdButton>("BOOK_NOW");
  const [body, setBody] = useState("");
  const [places, setPlaces] = useState<AdPlace[]>([]);
  const [ageMin, setAgeMin] = useState(21);
  const [ageMax, setAgeMax] = useState(45);
  const [gender, setGender] = useState<"all" | "male" | "female">("all");
  const [interests, setInterests] = useState<AdInterest[]>([]);
  const [daily, setDaily] = useState(Math.max(info.minDaily, 15000));
  const [days, setDays] = useState(7);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [writing, setWriting] = useState(false);

  async function askAlexis() {
    setWriting(true);
    const res = await writeAdText([title, body].filter((x) => x.trim()).join("\n"), services.find((x) => x.slug === service)?.name ?? "");
    setWriting(false);
    if (!res.ok) return toast.error(res.error);
    setTitle(res.data!.title);
    setBody(res.data!.body);
    toast.success("Alexis wrote it", { description: "Change anything you like, or ask again for another." });
  }

  useEffect(() => {
    // A flyer just made shows first, chosen.
    const made: Album[] = flyer ? [{ albumId: flyer.albumId, title: "Your flyer", photos: [{ id: flyer.id, thumbUrl: flyer.url }] }] : [];
    void adPhotoChoices().then((r) => setAlbums([...made, ...(r.ok ? r.data! : [])]));
    void adServices().then((r) => (r.ok ? setServices(r.data!) : null));
  }, [flyer]);

  const price = adPrice(daily, days, info.feePercent);
  const short = !info.practice && info.balance !== null && info.balance < price.total;
  // How it's paid (owner, 2026-11-29): the Aming card, or MTN / Airtel through HivePay.
  const [payBy, setPayBy] = useState<"card" | "mtn" | "airtel">("mtn");
  const [waiting, setWaiting] = useState<{ id: string; total: number } | null>(null);

  function submit() {
    setError(null);
    if (steps.step === 0 && (!photo || !title.trim() || !body.trim())) return setError("Pick a photo and write the headline and text.");
    if (steps.step === 1 && !places.length) return setError("Pick at least one town.");
    if (!steps.last) return steps.next();
    if (daily < info.minDaily) return setError(`The smallest daily budget is ${ugx(info.minDaily)}.`);
    if (!photo) return steps.go(0);
    setPending(true);
    if (!info.practice && payBy === "card" && short) return setError(`There isn't ${ugx(price.total)} on your Aming card. Pay with MTN or Airtel.`);
    void startAd({ serviceSlug: service || null, title, body, albumId: photo.albumId, photoId: photo.id, places, ageMin, ageMax, gender, interests, dailyBudget: daily, days, button, pay: payBy === "card" ? "card" : "mobile" }).then((res) => {
      setPending(false);
      if (!res.ok) return setError(res.error);
      if (res.data!.awaitingPayment) setWaiting({ id: res.data!.id, total: res.data!.total });
      else onStarted();
    });
  }

  if (waiting && payBy !== "card") {
    return (
      <FormSheet open onClose={onClose} title="Pay for your ad">
        <div className="space-y-3">
          <p className="text-sm text-muted">Meta checked your ad and it&apos;s fine. Approve {ugx(waiting.total)} on your phone; the ad goes to Meta the moment it&apos;s paid. Your receipt comes in your Aming chat.</p>
          <MobileMoneyPay amount={waiting.total} network={payBy} start={(phone) => payAdWithMobileMoney(waiting.id, phone)} onDone={onStarted} />
        </div>
      </FormSheet>
    );
  }

  return (
    <FormSheet open onClose={onClose} title="New ad" size="lg">
      <StepForm
        titles={STEPS}
        steps={{ ...steps, next: submit }}
        heading={steps.step === 0 ? "What people see" : steps.step === 1 ? "Who sees it" : "How much, for how long"}
        submitLabel={info.practice ? "Start practice ad" : `Start ad · ${ugx(price.total)}`}
        pending={pending}
        error={error}
        onSubmit={submit}
      >
        {steps.step === 0 ? (
          <>
            <Field label="It leads to">
              <Select value={service} onChange={(e) => setService(e.target.value)}>
                <option value="">My page</option>
                {services.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div>
              <p className="mb-2 text-xs font-medium text-muted">Photo</p>
              {!albums ? (
                <div className="h-28 animate-pulse rounded-xl bg-gray-100 dark:bg-white/5" />
              ) : !albums.length ? (
                <p className="text-sm text-muted">Add photos to a public album or a service&apos;s gallery first.</p>
              ) : (
                <div className="max-h-72 space-y-3 overflow-y-auto pr-1" style={{ scrollbarWidth: "none" }}>
                  {albums.map((a) => (
                    <div key={a.albumId}>
                      <p className="mb-1 text-xs text-muted">{a.title}</p>
                      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                        {a.photos.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setPhoto({ albumId: a.albumId, id: p.id, url: p.thumbUrl })}
                            className={`aspect-square overflow-hidden rounded-lg ring-offset-2 ring-offset-surface ${photo?.id === p.id ? "ring-3 ring-brand-500" : "hover:opacity-80"}`}
                          >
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
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-50 px-3 py-2 dark:bg-brand-500/10">
              <p className="min-w-0 text-xs text-brand-800 dark:text-brand-200">{title || body ? "Alexis can improve what you wrote." : "Pick the service, or write a few words, and Alexis writes it."}</p>
              <Button size="sm" variant="secondary" loading={writing} disabled={writing || (!title.trim() && !body.trim() && !service)} onClick={askAlexis}>
                <Sparkle className="size-4" /> {title || body ? "Improve with Alexis" : "Write with Alexis"}
              </Button>
            </div>
            <Field label="Headline" hint={`${title.length}/40 is best`}>
              <TextInput value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Book your wedding shoot for December" />
            </Field>
            <Field label="Text">
              <TextArea value={body} maxLength={1000} rows={3} onChange={(e) => setBody(e.target.value)} placeholder="Beautiful photos that last forever. Packages from UGX 1,500,000 — message us to check your date." />
            </Field>
            <div>
              <p className="mb-2 text-xs font-medium text-muted">Button on the ad</p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(AD_BUTTONS) as AdButton[]).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setButton(b)}
                    className={`min-h-11 rounded-xl border text-sm font-semibold ${button === b ? "border-brand-500 bg-brand-25 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300" : "border-border bg-surface hover:bg-background"}`}
                  >
                    {AD_BUTTONS[b]}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : steps.step === 1 ? (
          <>
            <Picker<AdPlace> label="Where (about 20 km around each town)" placeholder="Kampala, Entebbe, Mbarara, Uganda…" picked={places} setPicked={setPlaces} search={findPlaces} keyOf={(p) => p.key} nameOf={(p) => p.name} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Age from">
                <TextInput type="number" min={13} max={65} value={ageMin} onChange={(e) => setAgeMin(Number(e.target.value))} />
              </Field>
              <Field label="Age to">
                <TextInput type="number" min={13} max={65} value={ageMax} onChange={(e) => setAgeMax(Number(e.target.value))} />
              </Field>
            </div>
            <div>
              <p className="mb-2 text-xs font-medium text-muted">Who</p>
              <div className="grid grid-cols-3 gap-2">
                {(["all", "female", "male"] as const).map((g) => (
                  <button key={g} type="button" onClick={() => setGender(g)} className={`min-h-10 rounded-xl border text-sm font-medium ${gender === g ? "border-brand-500 bg-brand-25 text-brand-700 dark:bg-brand-500/10" : "border-border"}`}>
                    {g === "all" ? "Everyone" : g === "female" ? "Women" : "Men"}
                  </button>
                ))}
              </div>
            </div>
            <Picker<AdInterest> label="Interested in (optional)" placeholder="Weddings, engagement, parenting…" picked={interests} setPicked={setInterests} search={findInterests} keyOf={(i) => i.id} nameOf={(i) => i.name} />
          </>
        ) : (
          <div className="grid gap-5 md:grid-cols-[1fr_17rem]">
            <div className="space-y-5">
              <div>
                <p className="mb-2 text-xs font-medium text-muted">A day</p>
                <div className="grid grid-cols-4 gap-2">
                  {[info.minDaily, 20000, 30000, 50000].filter((v, i, a) => v >= info.minDaily && a.indexOf(v) === i).map((v) => (
                    <button key={v} type="button" onClick={() => setDaily(v)} className={`min-h-11 rounded-xl border text-sm font-semibold tnum ${daily === v ? "border-brand-500 bg-brand-25 text-brand-700 dark:bg-brand-500/10" : "border-border"}`}>
                      {(v / 1000).toLocaleString("en-UG")}k
                    </button>
                  ))}
                </div>
                <TextInput className="mt-2" type="number" min={info.minDaily} step={1000} value={daily} onChange={(e) => setDaily(Number(e.target.value))} aria-label="Budget a day (UGX)" />
              </div>
              <div>
                <p className="mb-2 text-xs font-medium text-muted">For</p>
                <div className="grid grid-cols-4 gap-2">
                  {[3, 7, 14, 30].map((d) => (
                    <button key={d} type="button" onClick={() => setDays(d)} className={`min-h-11 rounded-xl border text-sm font-semibold ${days === d ? "border-brand-500 bg-brand-25 text-brand-700 dark:bg-brand-500/10" : "border-border"}`}>
                      {d} days
                    </button>
                  ))}
                </div>
              </div>
              <dl className="space-y-1.5 rounded-2xl bg-background p-4 text-sm">
                <div className="flex justify-between font-bold">
                  <dt>Total for {days} days</dt>
                  <dd className="tnum">{info.practice ? <s className="text-muted">{ugx(price.total)}</s> : ugx(price.total)}</dd>
                </div>
                {info.practice ? <p className="pt-1 text-xs font-medium text-warning-700 dark:text-warning-500">Practice: nothing is taken from your card.</p> : null}
                <p className="pt-1 text-xs text-muted">What isn&apos;t spent comes back when it ends. No messages after a while: it stops by itself.</p>
              </dl>
              {info.practice ? null : (
                <div>
                  <p className="mb-2 text-xs font-medium text-muted">Pay with</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ["mtn", "MTN", null],
                        ["airtel", "Airtel", null],
                        ["card", "Aming card", info.balance !== null ? ugx(info.balance) : null],
                      ] as const
                    ).map(([key, label, sub]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPayBy(key)}
                        className={`min-h-12 rounded-xl border px-2 text-sm font-semibold ${payBy === key ? "border-brand-500 bg-brand-25 text-brand-700 dark:bg-brand-500/10" : "border-border"}`}
                      >
                        {label}
                        {sub ? <span className={`block text-[11px] font-normal tnum ${key === "card" && short ? "text-error-600" : "text-muted"}`}>{sub}</span> : null}
                      </button>
                    ))}
                  </div>
                  <p className="pt-1.5 text-xs text-muted">{payBy === "card" ? "Taken from your Aming card when you start." : "Through HivePay: approve the prompt on your phone, then the ad goes to Meta."}</p>
                </div>
              )}
            </div>
            <Preview pageName={info.pageName} photo={photo?.url ?? null} title={title} body={body} button={AD_BUTTONS[button]} />
          </div>
        )}
      </StepForm>
    </FormSheet>
  );
}

/** How it shows in the Facebook / Instagram feed. */
function Preview({ pageName, photo, title, body, button }: { pageName: string | null; photo: string | null; title: string; body: string; button: string }) {
  return (
    <div className="h-fit overflow-hidden rounded-2xl border border-border bg-surface text-sm shadow-theme-sm">
      <div className="flex items-center gap-2 p-3">
        <span className="grid size-8 place-items-center rounded-full bg-brand-500 text-xs font-bold text-white">A</span>
        <span className="min-w-0">
          <span className="block truncate text-xs font-semibold">{pageName ?? "Aming"}</span>
          <span className="block text-[11px] text-muted">Sponsored</span>
        </span>
      </div>
      <p className="line-clamp-3 px-3 pb-2 text-xs">{body || "Your text"}</p>
      <div className="aspect-square bg-gray-100 dark:bg-white/5">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed link to the business's photo
          <img src={photo} alt="" className="size-full object-cover" />
        ) : null}
      </div>
      <div className="flex items-center gap-2 bg-background p-3">
        <span className="line-clamp-2 min-w-0 flex-1 text-xs font-semibold">{title || "Your headline"}</span>
        <span className="shrink-0 rounded-md bg-gray-200 px-2.5 py-1.5 text-[11px] font-semibold dark:bg-white/10">{button}</span>
      </div>
    </div>
  );
}

/** Search Meta's towns or interests, and keep the picks as chips. */
function Picker<T>({
  label,
  placeholder,
  picked,
  setPicked,
  search,
  keyOf,
  nameOf,
}: {
  label: string;
  placeholder: string;
  picked: T[];
  setPicked: (v: T[]) => void;
  search: (q: string) => Promise<{ ok: true; data?: T[] } | { ok: false; error: string }>;
  keyOf: (t: T) => string;
  nameOf: (t: T) => string;
}) {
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
        <ul className="mt-1 max-h-48 overflow-y-auto rounded-xl border border-border bg-surface" style={{ scrollbarWidth: "none" }}>
          {shown.map((t) => (
            <li key={keyOf(t)}>
              <button
                type="button"
                onClick={() => {
                  if (!picked.some((p) => keyOf(p) === keyOf(t))) setPicked([...picked, t].slice(0, 10));
                  setQ("");
                }}
                className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-white/5"
              >
                {nameOf(t)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
