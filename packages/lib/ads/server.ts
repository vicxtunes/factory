import "server-only";

// Ads for businesses (./core.ts): run from Aming's own Facebook / Instagram
// Page and Meta ad account, through Zernio's Ads API (docs.zernio.com/platforms/meta-ads,
// read 2026-11-28). The boss connects Aming's Page and picks the ad account
// once (Dashboard → Studios → Ads); a business on Social Media starts ads from
// My Business → Social Media → Ads. The ad leads to the business's Aming page
// (?via=ad&ad=<id>), where "Message us" makes the visitor its lead.
// Table: supabase/migrations/20270201100000_studio_ads.sql.

import { clientUrl } from "@repo/lib/client-portal/paths";
import { AppError } from "@repo/lib/kernel/core";
import { messagesOn } from "@repo/lib/business-messages/server";
import { offerings } from "@repo/lib/offerings/server";
import { photos } from "@repo/lib/photos/server";
import { tell } from "@repo/lib/pro/server";
import { socialOn } from "@repo/lib/social/server";
import { call, zernioReady } from "@repo/lib/social/zernio";
import { portal } from "@repo/lib/studio-portal/server";
import { studioScope, type Studio } from "@repo/lib/studios/core";
import { studios } from "@repo/lib/studios/server";
import { createAdminClient } from "@repo/lib/supabase/admin";
import { formatAmount } from "@repo/lib/tenancy/format";

import { AD_BUTTONS, adPrice, adRefund, fromShillings, isLive, shouldAutoStop, toShillings, type AdButton, type AdInterest, type AdPlace, type AdStatus, type StudioAd } from "./core";

const db = () => createAdminClient();

/** A refusal whose words can be shown. */
export class AdsError extends AppError {}

const AMING_PROFILE = "aming-ads";
/** A finished ad's money is settled this long after, once Meta's last spend is in. */
const SETTLE_AFTER_MS = 6 * 3_600_000;
/** Meta's smallest radius around a town (km). */

// ── The boss's setup ──────────────────────────────────────────────────────

export interface AdsSettings {
  enabled: boolean;
  zernioProfileId: string | null;
  zernioAccountId: string | null;
  pageName: string | null;
  adAccountId: string | null;
  adAccountName: string | null;
  currency: string | null;
  feePercent: number;
  minDailyUgx: number;
  autoStopUgx: number;
}

export async function adsSettings(): Promise<AdsSettings> {
  const { data, error } = await db().from("ads_settings").select("*").single();
  if (error) throw new Error(`ads: settings: ${error.message}`);
  return {
    enabled: data.enabled,
    zernioProfileId: data.zernio_profile_id,
    zernioAccountId: data.zernio_account_id,
    pageName: data.page_name,
    adAccountId: data.ad_account_id,
    adAccountName: data.ad_account_name,
    currency: data.currency,
    feePercent: Number(data.fee_percent),
    minDailyUgx: Number(data.min_daily_ugx),
    autoStopUgx: Number(data.auto_stop_ugx),
  };
}

async function saveSettings(patch: Record<string, unknown>): Promise<void> {
  const { error } = await db().from("ads_settings").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", true);
  if (error) throw new Error(`ads: settings: ${error.message}`);
}

export async function saveAdRules(s: { enabled: boolean; feePercent: number; minDailyUgx: number; autoStopUgx: number }): Promise<void> {
  const current = await adsSettings();
  if (s.enabled && !current.adAccountId) throw new AdsError("Connect Aming's Facebook and pick the ad account first.");
  await saveSettings({ enabled: s.enabled, fee_percent: s.feePercent, min_daily_ugx: s.minDailyUgx, auto_stop_ugx: s.autoStopUgx });
}

/** Zernio's sign-in for Aming's own Facebook with ads (the boss, once). */
export async function adsConnectUrl(back: string): Promise<string> {
  let { zernioProfileId } = await adsSettings();
  if (!zernioProfileId) {
    try {
      const r = await call<{ profile: { _id: string } }>("POST", "/profiles", { name: "Aming ads", externalId: AMING_PROFILE, timezone: "Africa/Kampala" }, { "Idempotency-Key": "profile-aming-ads" });
      zernioProfileId = r.profile._id;
    } catch (err) {
      zernioProfileId = (err as { data?: { details?: { existingProfileId?: string } } }).data?.details?.existingProfileId ?? null;
      if (!zernioProfileId) throw err;
    }
    await saveSettings({ zernio_profile_id: zernioProfileId });
  }
  const q = new URLSearchParams({ profileId: zernioProfileId, redirect_url: back });
  const r = await call<{ authUrl: string }>("GET", `/connect/facebook/ads?${q}`);
  return r.authUrl;
}

export interface AdAccountChoice {
  zernioAccountId: string;
  pageName: string;
  adAccountId: string;
  name: string;
  currency: string;
  usable: boolean;
  why: string | null;
}

/** The ad accounts reachable through Aming's connected Facebook. */
export async function adAccountChoices(): Promise<AdAccountChoice[]> {
  const { zernioProfileId } = await adsSettings();
  if (!zernioProfileId) return [];
  type Acc = { _id: string; platform: string; displayName?: string; username?: string };
  // Aming's ads profile, and any Meta ads login in Aming's Zernio (the boss may connect it in Zernio's own dashboard, 2026-11-28).
  const [own, ads] = await Promise.all([
    call<{ accounts: Acc[] }>("GET", `/accounts?profileId=${encodeURIComponent(zernioProfileId)}&limit=50`),
    call<{ accounts: Acc[] }>("GET", `/accounts?category=ads&platform=metaads&limit=50`).catch(() => ({ accounts: [] as Acc[] })),
  ]);
  const seen = new Set<string>();
  const accounts = [...(own.accounts ?? []), ...(ads.accounts ?? [])].filter((a) => !seen.has(a._id) && !!seen.add(a._id));
  const out: AdAccountChoice[] = [];
  for (const a of accounts.filter((x) => x.platform === "facebook" || x.platform === "metaads")) {
    try {
      const r = await call<{ accounts: { id: string; name: string; currency: string; selectable?: boolean; unusableReason?: string | null }[] }>("GET", `/ads/accounts?accountId=${encodeURIComponent(a._id)}`);
      for (const acc of r.accounts ?? []) {
        out.push({ zernioAccountId: a._id, pageName: a.displayName ?? a.username ?? "Facebook", adAccountId: acc.id, name: acc.name, currency: acc.currency, usable: acc.selectable !== false, why: acc.unusableReason ?? null });
      }
    } catch (err) {
      console.error("ads: listing ad accounts failed:", a._id, err);
    }
  }
  return out;
}

export async function pickAdAccount(choice: { zernioAccountId: string; adAccountId: string }): Promise<void> {
  const found = (await adAccountChoices()).find((c) => c.zernioAccountId === choice.zernioAccountId && c.adAccountId === choice.adAccountId);
  if (!found) throw new AdsError("That ad account isn't reachable. Connect again.");
  if (!found.usable) throw new AdsError(`Meta won't run ads from it: ${found.why ?? "check it in Ads Manager"}.`);
  await saveSettings({ zernio_account_id: found.zernioAccountId, page_name: found.pageName, ad_account_id: found.adAccountId, ad_account_name: found.name, currency: found.currency });
}

/** Ads across all businesses this month, for the boss. */
export async function adsSummary(): Promise<{ running: number; thisMonth: number; spend: number; fees: number }> {
  const monthStart = new Date(new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 8) + "01T00:00:00+03:00").toISOString();
  const { data } = await db().from("studio_ads").select("status, spend, fee, budget, created_at").gte("created_at", monthStart).returns<{ status: AdStatus; spend: number; fee: number; budget: number }[]>();
  const rows = data ?? [];
  return {
    running: rows.filter((r) => r.status === "running").length,
    thisMonth: rows.length,
    spend: rows.reduce((s, r) => s + Number(r.spend), 0),
    fees: rows.reduce((s, r) => s + (r.budget > 0 ? Math.round((Number(r.fee) * Math.min(Number(r.spend), Number(r.budget))) / Number(r.budget)) : 0), 0),
  };
}

// ── A business's ads ──────────────────────────────────────────────────────

/** Whether this business sees Ads: it has Social Media and Messages (its ads' visitors write to it there). */
export async function adsShown(tenantId: string): Promise<boolean> {
  return zernioReady() && (await socialOn(tenantId)) && (await messagesOn(tenantId));
}

/** Whether it can start ads now: it sees them, and the boss connected Aming's ad account and switched ads on. */
export async function adsOn(tenantId: string): Promise<boolean> {
  if (!(await adsShown(tenantId))) return false;
  const s = await adsSettings();
  return s.enabled && !!s.adAccountId && !!s.zernioAccountId;
}

async function ugxPerUsd(): Promise<number> {
  const { data } = await db().from("assistant_settings").select("ugx_per_usd").single<{ ugx_per_usd: number }>();
  return Number(data?.ugx_per_usd ?? 3700);
}

/** Towns for practice ads, before Meta's own list can be searched (Aming's ad account not connected). */
const PRACTICE_TOWNS = ["Kampala", "Entebbe", "Wakiso", "Mukono", "Jinja", "Mbarara", "Gulu", "Mbale", "Masaka", "Fort Portal", "Lira", "Arua", "Hoima", "Soroti", "Kabale", "Kasese", "Tororo", "Mityana", "Mubende", "Iganga", "Nairobi", "Kigali", "Dar es Salaam"];
const PRACTICE_INTERESTS = ["Weddings", "Engagement", "Bride", "Wedding photography", "Parenting", "Babies", "Birthday", "Graduation", "Fashion", "Photography", "Events", "Introduction ceremony", "Family", "Travel", "Business"];
const practiceFind = (list: string[], q: string) => list.filter((n) => n.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 10);

/** Ugandan towns as pins (Meta refuses city targeting in Uganda, 2026-11-28): centre and how far around it. */
const UG_TOWNS: Record<string, [number, number]> = {
  Kampala: [0.3476, 32.5825], Kira: [0.3972, 32.6389], Nansana: [0.3639, 32.5286], Wakiso: [0.4044, 32.4594], Entebbe: [0.0512, 32.4637],
  Mukono: [0.3533, 32.7553], Lugazi: [0.3688, 32.9409], Jinja: [0.4244, 33.2042], Iganga: [0.6092, 33.4686], Mbale: [1.0827, 34.175],
  Tororo: [0.6928, 34.1806], Busia: [0.4544, 34.0758], Soroti: [1.7146, 33.6111], Lira: [2.2499, 32.8999], Gulu: [2.7724, 32.2881],
  Kitgum: [3.2783, 32.8867], Arua: [3.0201, 30.9111], Moroto: [2.5345, 34.6664], Masindi: [1.6744, 31.715], Hoima: [1.4331, 31.3524],
  "Fort Portal": [0.671, 30.275], Kasese: [0.1833, 30.0833], Mubende: [0.5578, 31.395], Mityana: [0.4175, 32.0228], Masaka: [-0.3338, 31.7341],
  Mbarara: [-0.6072, 30.6545], Bushenyi: [-0.5853, 30.2114], Ntungamo: [-0.8794, 30.2642], Kabale: [-1.2486, 29.9899],
};
const PIN_KM = 20;
const pinOf = (town: string): AdPlace => ({ key: `pin:${town}`, name: `${town}, Uganda`, type: "pin" });

/** Places for "Who sees it": Ugandan towns (pins), Meta's regions and countries, cities outside Uganda. */
export async function searchPlaces(q: string): Promise<AdPlace[]> {
  const s = await adsSettings();
  if (q.trim().length < 2) return [];
  if (!s.zernioAccountId || !s.enabled) return practiceFind(PRACTICE_TOWNS, q).map((n) => ({ key: `practice:${n}`, name: n }));
  // Every kind of place; Meta refuses city targeting in Uganda ("City targeting isn't supported
  // in the country", 2026-11-28), so Ugandan cities are left out and its districts (regions) used.
  const p = new URLSearchParams({ accountId: s.zernioAccountId, q: q.trim().slice(0, 60), dimension: "geo", geoType: "all", countryCode: "UG" });
  const r = await call<{ results: { id: string; name: string; type?: string; path?: string[]; countryCode?: string }[] }>("GET", `/ads/targeting/search?${p}`);
  const places: AdPlace[] = practiceFind(Object.keys(UG_TOWNS), q).map(pinOf);
  for (const x of r.results ?? []) {
    const type = x.type === "country" || x.type === "region" ? x.type : x.type === "city" ? "city" : null;
    if (!type || (type === "city" && (x.countryCode ?? "UG").toUpperCase() === "UG")) continue;
    places.push({ key: String(x.id), name: x.path?.length ? x.path.join(", ") : x.name, type });
  }
  if (/^ug|uganda/i.test(q.trim()) && !places.some((x) => x.type === "country" && x.key === "UG")) places.unshift({ key: "UG", name: "All of Uganda", type: "country" });
  return places.slice(0, 10);
}

/** Interests (Meta's) for "Who sees it": weddings, parenting… */
export async function searchInterests(q: string): Promise<AdInterest[]> {
  const s = await adsSettings();
  if (q.trim().length < 2) return [];
  if (!s.zernioAccountId || !s.enabled) return practiceFind(PRACTICE_INTERESTS, q).map((n) => ({ id: `practice:${n}`, name: n }));
  const p = new URLSearchParams({ accountId: s.zernioAccountId, q: q.trim().slice(0, 60), dimension: "interest" });
  const r = await call<{ results: { id: string; name: string }[] }>("GET", `/ads/targeting/search?${p}`);
  return (r.results ?? []).slice(0, 10).map((x) => ({ id: String(x.id), name: x.name }));
}

/** Photos the business may advertise with: its public albums and its services' galleries. */
export async function adPhotos(studio: Studio): Promise<{ albumId: string; title: string; photos: { id: string; thumbUrl: string; largeUrl: string }[] }[]> {
  const scope = studioScope(studio);
  const services = (await offerings.showroom(scope, "service")).flatMap((c) => c.services);
  const galleries = (await Promise.all(services.slice(0, 20).map((s) => photos.serviceGallery(scope, s.id)))).filter((a): a is NonNullable<typeof a> => !!a);
  const albums = [...galleries, ...(await photos.albums(scope, true)).slice(0, 10)];
  const out = [];
  for (const a of albums) {
    const list = await photos.photos(scope, a.id);
    if (list.length) out.push({ albumId: a.id, title: a.title, photos: list.slice(0, 24).map((p) => ({ id: p.id, thumbUrl: p.thumbUrl, largeUrl: p.largeUrl })) });
  }
  return out;
}

/** What a flyer is made from (owner, 2026-12-01): the business, its logo, each service's packages, its contact numbers and the list of services it offers. */
export interface PriceListData {
  studioName: string;
  logoUrl: string | null;
  /** The business's brand colour (hex), for flyers that accent with it. */
  brandColor: string | null;
  /** The business's contact numbers (phone, phone2), for flyers that show them. */
  phones: string[];
  /** Every service the business offers, by name — for the "Book a session" checklist. */
  serviceNames: string[];
  services: {
    slug: string;
    name: string;
    description: string | null;
    packages: { name: string; price: string; inclusions: string[]; note: string | null }[];
    /** The photos on the service's page: a flyer is made from each to choose from (owner, 2026-12-01). */
    photos: { id: string; thumbUrl: string; largeUrl: string }[];
  }[];
}

/** Short price for a flyer: UGX 350K, UGX 1.5M. */
const shortPrice = (currency: string, n: number) => {
  const cut = (v: number) => (Math.round(v * 10) / 10).toString();
  return `${currency} ${n >= 1_000_000 ? `${cut(n / 1_000_000)}M` : n >= 1_000 ? `${cut(n / 1_000)}K` : n.toLocaleString("en-UG")}`;
};

export async function priceListData(studio: Studio): Promise<PriceListData> {
  const scope = studioScope(studio);
  const { studioAccess } = await import("@repo/lib/studio-access/server");
  const [cats, logoUrl] = await Promise.all([offerings.showroom(scope, "service"), studioAccess.logoUrl(studio.logoKey)]);
  const all = cats.flatMap((c) => c.services);
  const galleries = await Promise.all(all.map((sv) => photos.serviceGallery(scope, sv.id)));
  const pics = await Promise.all(galleries.map((g) => (g ? photos.photos(scope, g.id) : [])));
  return {
    studioName: studio.name,
    logoUrl,
    brandColor: studio.brandColor,
    phones: [studio.phone, studio.phone2].filter((p): p is string => !!p && !!p.trim()),
    serviceNames: all.map((sv) => sv.name),
    services: all
      .map((sv, i) => ({
        slug: sv.slug,
        name: sv.name,
        description: sv.description,
        packages: sv.packages
          .filter((p) => !p.archivedAt)
          .sort((a, b) => a.position - b.position)
          .map((p) => ({ name: p.name, price: shortPrice(scope.currency, p.price), inclusions: p.inclusions.filter((x) => x.trim()).slice(0, 4), note: p.description?.trim() || null })),
        photos: pics[i]!.slice(0, 30).map((p) => ({ id: p.id, thumbUrl: p.thumbUrl, largeUrl: p.largeUrl })),
      }))
      .filter((sv) => sv.packages.length),
  };
}

/** The private album a flyer is saved into to be used as an ad (made the first time). */
export async function flyerAlbum(studio: Studio): Promise<string> {
  const scope = studioScope(studio);
  const found = (await photos.albums(scope)).find((a) => a.kind === "portfolio" && !a.isPublic && a.title === "Ad flyers");
  return found?.id ?? photos.createAlbum(scope, { title: "Ad flyers", isPublic: false });
}

/** Where an ad leads: its chat room on the business's page, Alexis ready with the ad pinned (owner, 2026-11-29). */
const adLink = (slug: string, adId: string) => clientUrl(`/${slug}/ad/${adId}`);

/** Places into Meta's fields: whole countries, regions (Uganda's districts), cities elsewhere. A country covers its own places, so they aren't sent with it (Meta refuses overlaps). */
function geoTargeting(places: AdPlace[]) {
  const countries = places.filter((p) => p.type === "country").map((p) => p.key);
  const inside = (p: AdPlace) => countries.some((c) => p.name.endsWith(c === "UG" ? "Uganda" : `, ${c}`));
  const pins = places.filter((p) => p.type === "pin" && !inside(p)).flatMap((p) => {
    const at = UG_TOWNS[p.key.slice(4)];
    return at ? [{ latitude: at[0], longitude: at[1], radius: PIN_KM, distanceUnit: "kilometer", name: p.key.slice(4) }] : [];
  });
  const regions = places.filter((p) => p.type === "region" && !inside(p)).map((p) => ({ key: p.key }));
  const cities = places.filter((p) => p.type === "city" && !inside(p)).map((p) => ({ key: p.key }));
  if (!countries.length && !regions.length && !cities.length && !pins.length) throw new AdsError("Pick the towns again: Meta needs places from its new list.");
  return { ...(countries.length ? { countries } : {}), ...(regions.length ? { regions } : {}), ...(cities.length ? { cities } : {}), ...(pins.length ? { customLocations: pins } : {}) };
}

export interface NewAd {
  serviceSlug: string | null;
  title: string;
  body: string;
  albumId: string;
  photoId: string;
  places: AdPlace[];
  ageMin: number;
  ageMax: number;
  gender: "all" | "male" | "female";
  interests: AdInterest[];
  dailyBudget: number;
  days: number;
  button: AdButton;
}

/** What starting this ad costs, for the form. */
export async function quote(dailyBudget: number, days: number): Promise<{ budget: number; fee: number; total: number; feePercent: number; minDaily: number }> {
  const s = await adsSettings();
  return { ...adPrice(dailyBudget, days, s.feePercent), feePercent: s.feePercent, minDaily: s.minDailyUgx };
}

/**
 * Starts an ad: the money comes off the owner's Aming card first, then the ad
 * goes to Meta (through Zernio). If Meta refuses it, the money goes back.
 */
type MetaAdFields = { title: string; body: string; places: AdPlace[]; age_min: number; age_max: number; gender: "all" | "male" | "female"; interests: AdInterest[]; budget: number; button: AdButton };

/** The ad as Meta gets it (through Zernio's create). */
function metaAd(s: AdsSettings, studioName: string, a: MetaAdFields, run: { startsAt: Date; endsAt: Date }, rate: number, imageUrl: string, link: string) {
  return {
    accountId: s.zernioAccountId,
    adAccountId: s.adAccountId,
    name: `${studioName} · ${a.title}`.slice(0, 200),
    goal: "traffic",
    // People who wait for the page to open, not the cheapest taps (the first real ad, 2026-11-30: 525 taps,
    // most never saw the page, nobody wrote), and only on Facebook and Instagram, not in games and apps.
    optimizationGoal: "LANDING_PAGE_VIEWS",
    placements: { publisherPlatforms: ["facebook", "instagram"] },
    budgetAmount: fromShillings(a.budget, s.currency, rate),
    budgetType: "lifetime",
    startDate: run.startsAt.toISOString(),
    endDate: run.endsAt.toISOString(),
    headline: a.title,
    body: a.body,
    imageUrl,
    callToAction: a.button,
    linkUrl: link,
    ...geoTargeting(a.places.slice(0, 10)),
    ageMin: a.age_min,
    ageMax: a.age_max,
    gender: a.gender,
    ...(a.interests.length ? { interests: a.interests.slice(0, 10) } : {}),
    status: "ACTIVE",
  };
}

/** From 10 minutes from now, for its days. */
const runFrom = (days: number) => {
  const startsAt = new Date(Date.now() + 10 * 60_000);
  return { startsAt, endsAt: new Date(startsAt.getTime() + days * 86_400_000) };
};

/**
 * A new ad. Meta checks it first (nothing created, nothing spent), so a refusal costs nothing.
 * Paid from the Aming card, it goes to Meta at once. Paid by MTN or Airtel (owner, 2026-11-29: real
 * money through HivePay), it waits for the payment (packages/lib/wallet: the money lands on the
 * owner's Aming card with its receipt, then this ad takes it: adPaidIn).
 */
export async function startAd(studio: Studio, actor: { id: string; name: string }, input: NewAd & { pay?: "card" | "mobile" }): Promise<{ id: string; awaitingPayment: boolean; total: number }> {
  if (!(await adsShown(studio.id))) throw new AdsError("Ads aren't open for your business yet.");
  // Until Aming's ad account is connected, ads are practice: nothing goes to Meta, no money moves.
  const practice = !(await adsOn(studio.id));
  const s = await adsSettings();
  const title = input.title.trim().slice(0, 120);
  const body = input.body.trim().slice(0, 1000);
  if (!title || !body) throw new AdsError("Write the ad's headline and text.");
  if (!input.places.length) throw new AdsError("Pick at least one town.");
  if (!practice) geoTargeting(input.places.slice(0, 10)); // before any money moves
  if (input.ageMin < 13 || input.ageMax > 65 || input.ageMin > input.ageMax) throw new AdsError("Check the ages (13 to 65).");
  const daily = Math.round(Number(input.dailyBudget));
  const days = Math.round(Number(input.days));
  if (!(daily >= s.minDailyUgx)) throw new AdsError(`The smallest daily budget is UGX ${s.minDailyUgx.toLocaleString("en-UG")}.`);
  if (!(days >= 1 && days <= 60)) throw new AdsError("Run it for 1 to 60 days.");
  const scope = studioScope(studio);
  const photo = (await photos.photos(scope, input.albumId)).find((p) => p.id === input.photoId);
  if (!photo) throw new AdsError("Pick one of your photos.");
  if (input.serviceSlug && !(await offerings.publicService(scope, input.serviceSlug, "service"))) throw new AdsError("That service isn't on your page any more.");
  const slug = await portal.currentSlug(studio.id);
  if (!slug) throw new AdsError("Your business has no page address yet.");

  const price = adPrice(daily, days, s.feePercent);
  const fields: MetaAdFields = { title, body, places: input.places.slice(0, 10), age_min: input.ageMin, age_max: input.ageMax, gender: input.gender, interests: input.interests.slice(0, 10), budget: price.budget, button: input.button in AD_BUTTONS ? input.button : "BOOK_NOW" };
  const mobile = !practice && input.pay === "mobile";
  if (!practice) {
    try {
      await call("POST", "/ads/create", { ...metaAd(s, studio.name, fields, runFrom(days), await ugxPerUsd(), photo.largeUrl, adLink(slug, "check")), validateOnly: true });
    } catch (err) {
      console.error("ads: Meta's check refused the ad:", studio.id, err);
      throw new AdsError(`Meta won't take this ad${err instanceof Error && !err.message.startsWith("Zernio") ? `: ${err.message}` : ""}. Nothing was taken.`);
    }
  }
  const run = practice ? { startsAt: new Date(), endsAt: new Date(Date.now() + days * 86_400_000) } : runFrom(days);
  const { data: row, error } = await db()
    .from("studio_ads")
    .insert({
      tenant_id: studio.id,
      service_slug: input.serviceSlug,
      title,
      body,
      album_id: input.albumId,
      photo_id: input.photoId,
      places: fields.places,
      age_min: input.ageMin,
      age_max: input.ageMax,
      gender: input.gender,
      interests: fields.interests,
      button: fields.button,
      daily_budget: daily,
      days,
      budget: price.budget,
      fee: price.fee,
      charged: price.total,
      starts_at: run.startsAt.toISOString(),
      ends_at: run.endsAt.toISOString(),
      created_by: actor.id,
      created_by_name: actor.name,
      practice,
      ...(practice ? { status: "running" } : mobile ? { status: "awaiting_payment" } : {}),
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !row) throw new Error(`ads: couldn't save: ${error?.message}`);
  if (practice || mobile) return { id: row.id, awaitingPayment: mobile, total: price.total };
  await chargeAndLaunch(row.id, actor);
  return { id: row.id, awaitingPayment: false, total: price.total };
}

/**
 * A link ad: a shareable lead room the business promotes off Facebook (TikTok, a
 * bio link, a WhatsApp status). No targeting, budget or money, and nothing goes
 * to Meta — just a pinned title / photo / service at /<slug>/ad/<id> whose first
 * message makes the visitor a lead, like a Meta ad's. Works whether or not
 * Aming's ad account is connected. Settled on creation so the ads cron skips it.
 */
export async function createLinkAd(studio: Studio, actor: { id: string; name: string }, input: { serviceSlug: string | null; title: string; body: string; albumId: string; photoId: string }): Promise<{ id: string; link: string }> {
  if (!(await adsShown(studio.id))) throw new AdsError("Ads aren't open for your business yet.");
  const title = input.title.trim().slice(0, 120);
  const body = input.body.trim().slice(0, 1000);
  if (!title || !body) throw new AdsError("Write the headline and text.");
  const scope = studioScope(studio);
  const photo = (await photos.photos(scope, input.albumId)).find((p) => p.id === input.photoId);
  if (!photo) throw new AdsError("Pick one of your photos.");
  if (input.serviceSlug && !(await offerings.publicService(scope, input.serviceSlug, "service"))) throw new AdsError("That service isn't on your page any more.");
  const slug = await portal.currentSlug(studio.id);
  if (!slug) throw new AdsError("Your business has no page address yet.");
  const now = new Date().toISOString();
  const { data: row, error } = await db()
    .from("studio_ads")
    .insert({
      tenant_id: studio.id,
      kind: "link",
      service_slug: input.serviceSlug,
      title,
      body,
      album_id: input.albumId,
      photo_id: input.photoId,
      button: "CHAT_WITH_US",
      daily_budget: 0,
      days: 1,
      budget: 0,
      fee: 0,
      charged: 0,
      starts_at: now,
      ends_at: now,
      status: "running",
      settled_at: now,
      refunded: 0,
      created_by: actor.id,
      created_by_name: actor.name,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !row) throw new Error(`ads: couldn't save link ad: ${error?.message}`);
  return { id: row.id, link: adLink(slug, row.id) };
}

/** An ad waiting for its mobile money, for the payment (packages/lib/wallet: startAdPayment). */
export async function adAwaitingPayment(tenantId: string, adId: string): Promise<{ id: string; title: string; total: number } | null> {
  const { data } = await db().from("studio_ads").select("id, title, charged").eq("id", adId).eq("tenant_id", tenantId).eq("status", "awaiting_payment").maybeSingle<{ id: string; title: string; charged: number }>();
  return data ? { id: data.id, title: data.title, total: Number(data.charged) } : null;
}

/** Its mobile money is on the owner's Aming card (packages/lib/wallet: announce): the ad takes it and goes to Meta. */
export async function adPaidIn(adId: string): Promise<void> {
  const { data } = await db().from("studio_ads").update({ status: "starting" }).eq("id", adId).eq("status", "awaiting_payment").select("created_by, created_by_name").maybeSingle<{ created_by: string; created_by_name: string }>();
  if (!data) return; // already taken, or given up
  try {
    await chargeAndLaunch(adId, { id: data.created_by, name: data.created_by_name });
  } catch (err) {
    // Said to the owner; the money stays on their Aming card (or came back to it).
    console.error("ads: a paid ad couldn't start:", adId, err);
  }
}

/** Takes the ad's money from the owner's Aming card and sends it to Meta; Meta refusing puts it all back. */
async function chargeAndLaunch(adId: string, actor: { id: string; name: string }): Promise<void> {
  const { data: ad } = await db().from("studio_ads").select("*").eq("id", adId).single<AdRow>();
  if (!ad) throw new Error(`ads: no ad ${adId}`);
  const studio = await studios.get(ad.tenant_id);
  if (!studio) throw new Error(`ads: no business for ad ${adId}`);
  const owner = studio.ownerClientId;
  const say = (title: string, text: string) => (owner ? tell(owner, title, text).catch(() => {}) : Promise.resolve());
  const total = Number(ad.charged);

  const { error: payError } = await db().rpc("studio_ad_charge", { p_tenant: studio.id, p_amount: total, p_note: `Ad: ${ad.title}`, p_actor_id: actor.id, p_actor_name: actor.name });
  if (payError) {
    await db().from("studio_ads").update({ status: "failed", stop_reason: "Not enough on the Aming card", settled_at: new Date().toISOString(), refunded: 0 }).eq("id", adId);
    if (payError.message.includes("WALLET:insufficient_funds")) {
      await say("Your ad didn't start", `"${ad.title}" needs UGX ${total.toLocaleString("en-UG")} on your Aming card. Nothing was taken.`);
      throw new AdsError(`There isn't UGX ${total.toLocaleString("en-UG")} on your Aming card. Pay with MTN or Airtel instead.`);
    }
    throw new Error(`ads: charge: ${payError.message}`);
  }

  const s = await adsSettings();
  const slug = await portal.currentSlug(studio.id);
  const photo = ad.album_id ? (await photos.photos(studioScope(studio), ad.album_id)).find((p) => p.id === ad.photo_id) : null;
  const run = runFrom(ad.days);
  try {
    if (!slug || !photo) throw new AdsError("The ad's photo or the business's page isn't there any more.");
    const payload = metaAd(s, studio.name, ad, run, await ugxPerUsd(), photo.largeUrl, adLink(slug, adId));
    const r = await call<{ ad?: { _id?: string; platformCampaignId?: string }; ads?: { _id?: string; platformCampaignId?: string }[] }>("POST", "/ads/create", payload, { "Idempotency-Key": `ad-${adId}` });
    // Zernio answers { ad } or { ads: [...] }; the first live ads (2026-11-28) came back without the id we read, so
    // Aming never followed them: take whichever shape came, else find the ad by its name.
    const made = r.ad ?? r.ads?.[0];
    const zernioId = made?._id ?? (await findMetaAd(s.zernioAccountId!, payload.name));
    if (!zernioId) console.error("ads: Meta took the ad but no id came back:", adId, JSON.stringify(r).slice(0, 500));
    await db()
      .from("studio_ads")
      .update({ status: "in_review", zernio_ad_id: zernioId, campaign_id: made?.platformCampaignId ?? null, starts_at: run.startsAt.toISOString(), ends_at: run.endsAt.toISOString() })
      .eq("id", adId);
    await say("Your ad is with Meta", `"${ad.title}" is in Meta's review. It usually shows within a few hours.`);
  } catch (err) {
    console.error("ads: Meta refused the ad:", adId, err);
    await db().from("studio_ads").update({ status: "failed", stop_reason: err instanceof Error ? err.message.slice(0, 300) : "Meta refused it" }).eq("id", adId);
    const { error: backError } = await db().rpc("studio_ad_refund", { p_ad: adId, p_amount: total });
    if (backError) {
      console.error("ads: MONEY NOT RETURNED for a refused ad:", adId, total, backError.message);
      throw new AdsError(`Meta didn't take the ad, and the money couldn't be put back by itself. Aming has been told and will return UGX ${total.toLocaleString("en-UG")}.`);
    }
    await say("Meta didn't take your ad", `"${ad.title}": UGX ${total.toLocaleString("en-UG")} is back on your Aming card.`);
    throw new AdsError(`Meta didn't take the ad${err instanceof Error && !err.message.startsWith("Zernio") ? `: ${err.message}` : ""}. Your money is back on your Aming card.`);
  }
}

/** What an ad's chat room pins (and Alexis sells from): the ad as people saw it, its service's starting price, and its packages to browse. */
export interface PinnedAd {
  id: string;
  title: string;
  body: string;
  photoUrl: string | null;
  service: { slug: string; name: string; from: string | null; packages: { name: string; price: string; inclusions: string[] }[] } | null;
}

export async function pinnedAd(studio: Studio, adId: string): Promise<PinnedAd | null> {
  if (!/^[0-9a-f-]{36}$/i.test(adId)) return null;
  const { data: ad } = await db().from("studio_ads").select("id, title, body, album_id, photo_id, service_slug").eq("id", adId).eq("tenant_id", studio.id).maybeSingle<{ id: string; title: string; body: string; album_id: string | null; photo_id: string | null; service_slug: string | null }>();
  if (!ad) return null;
  const scope = studioScope(studio);
  const [photo, service] = await Promise.all([
    ad.album_id ? photos.photos(scope, ad.album_id).then((list) => list.find((p) => p.id === ad.photo_id) ?? null) : null,
    ad.service_slug ? offerings.publicService(scope, ad.service_slug, "service") : null,
  ]);
  const live = (service?.packages ?? []).filter((p) => !p.archivedAt && p.price > 0).sort((a, b) => a.position - b.position);
  const prices = live.map((p) => p.price);
  return {
    id: ad.id,
    title: ad.title,
    body: ad.body,
    photoUrl: photo?.largeUrl ?? null,
    service: service
      ? {
          slug: service.slug,
          name: service.name,
          from: prices.length ? formatAmount(scope, Math.min(...prices)) : null,
          packages: live.map((p) => ({ name: p.name, price: formatAmount(scope, p.price), inclusions: p.inclusions.filter((x) => x.trim()).slice(0, 4) })),
        }
      : null,
  };
}

/** The ad pinned in a lead's chat: the one it came from, if it did. */
export async function pinnedAdOfChat(studio: Studio, chatId: string): Promise<PinnedAd | null> {
  if (!/^[0-9a-f-]{36}$/i.test(chatId)) return null;
  const { data: lead } = await db().from("business_leads").select("ad_ref").eq("tenant_id", studio.id).eq("chat_id", chatId).eq("source", "ad").not("ad_ref", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle<{ ad_ref: string }>();
  return lead ? pinnedAd(studio, lead.ad_ref) : null;
}

type AdRow = {
  id: string;
  tenant_id: string;
  kind: "meta" | "link";
  service_slug: string | null;
  title: string;
  body: string;
  album_id: string | null;
  photo_id: string | null;
  places: AdPlace[];
  age_min: number;
  age_max: number;
  gender: "all" | "male" | "female";
  interests: AdInterest[];
  daily_budget: number;
  days: number;
  budget: number;
  fee: number;
  charged: number;
  starts_at: string;
  ends_at: string;
  status: AdStatus;
  stop_reason: string | null;
  zernio_ad_id: string | null;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  refunded: number | null;
  finished_at: string | null;
  settled_at: string | null;
  practice: boolean;
  created_at: string;
  button: AdButton;
};

/** The business's ads, newest first, with the leads each brought. */
export async function listAds(studio: Studio): Promise<StudioAd[]> {
  const { data, error } = await db().from("studio_ads").select("*").eq("tenant_id", studio.id).order("created_at", { ascending: false }).limit(100).returns<AdRow[]>();
  if (error) throw new Error(`ads: ${error.message}`);
  if (!data.length) return [];
  const scope = studioScope(studio);
  const albumIds = [...new Set(data.flatMap((a) => (a.album_id ? [a.album_id] : [])))];
  const urls = new Map<string, string>();
  for (const albumId of albumIds) {
    try {
      for (const p of await photos.photos(scope, albumId)) urls.set(p.id, p.thumbUrl);
    } catch {
      /* a removed album: no picture */
    }
  }
  const results = await leadResults(studio.id, data.map((a) => a.id));
  const slug = (await portal.currentSlug(studio.id)) ?? "";
  return data.map((a) => ({
    id: a.id,
    kind: a.kind,
    title: a.title,
    body: a.body,
    serviceSlug: a.service_slug,
    photoUrl: a.photo_id ? (urls.get(a.photo_id) ?? null) : null,
    places: a.places,
    ageMin: a.age_min,
    ageMax: a.age_max,
    gender: a.gender,
    interests: a.interests,
    dailyBudget: Number(a.daily_budget),
    days: a.days,
    budget: Number(a.budget),
    fee: Number(a.fee),
    charged: Number(a.charged),
    startsAt: a.starts_at,
    endsAt: a.ends_at,
    status: a.status,
    stopReason: a.stop_reason,
    spend: Number(a.spend),
    impressions: Number(a.impressions),
    reach: Number(a.reach),
    clicks: Number(a.clicks),
    refunded: a.refunded === null ? null : Number(a.refunded),
    practice: a.practice,
    link: adLink(slug, a.id),
    ...(results.get(a.id) ?? { leads: 0, booked: 0, paid: 0 }),
    createdAt: a.created_at,
  }));
}

/** Leads each ad brought, and how many of them booked and paid (packages/lib/business-messages/leads.ts). */
async function leadResults(tenantId: string, adIds: string[]): Promise<Map<string, { leads: number; booked: number; paid: number }>> {
  const { data } = await db().from("business_leads").select("id, ad_ref").eq("tenant_id", tenantId).eq("source", "ad").in("ad_ref", adIds).returns<{ id: string; ad_ref: string }[]>();
  const out = new Map<string, { leads: number; booked: number; paid: number }>();
  if (!data?.length) return out;
  const { leadProgress } = await import("@repo/lib/business-messages/leads");
  const progress = await leadProgress(tenantId, data.map((l) => l.id));
  for (const l of data) {
    const r = out.get(l.ad_ref) ?? { leads: 0, booked: 0, paid: 0 };
    r.leads += 1;
    const st = progress.get(l.id);
    if (st === "booked" || st === "paid") r.booked += 1;
    if (st === "paid") r.paid += 1;
    out.set(l.ad_ref, r);
  }
  return out;
}

async function adOf(studio: Studio, adId: unknown): Promise<AdRow> {
  if (typeof adId !== "string" || !/^[0-9a-f-]{36}$/.test(adId)) throw new AdsError("That ad isn't here.");
  const { data } = await db().from("studio_ads").select("*").eq("id", adId).eq("tenant_id", studio.id).maybeSingle<AdRow>();
  if (!data) throw new AdsError("That ad isn't here.");
  return data;
}

async function setMetaStatus(zernioAdId: string, status: "paused" | "active"): Promise<void> {
  await call("PUT", `/ads/${encodeURIComponent(zernioAdId)}/status`, { status, platform: "facebook" });
}

export async function pauseAd(studio: Studio, adId: unknown, paused: boolean): Promise<void> {
  const ad = await adOf(studio, adId);
  if ((!ad.zernio_ad_id && !ad.practice) || !(paused ? ["running", "in_review"] : ["paused"]).includes(ad.status)) throw new AdsError(paused ? "Only a running ad can be paused." : "Only a paused ad can go on.");
  if (!paused && new Date(ad.ends_at).getTime() <= Date.now()) throw new AdsError("Its days are over.");
  if (ad.zernio_ad_id) await setMetaStatus(ad.zernio_ad_id, paused ? "paused" : "active");
  await db().from("studio_ads").update({ status: paused ? "paused" : "running" }).eq("id", ad.id);
}

/** Stops it for good: Meta stops showing it, and the unspent money goes back once its last spend is read. */
export async function stopAd(studio: Studio, adId: unknown): Promise<void> {
  const ad = await adOf(studio, adId);
  if (!isLive(ad.status)) throw new AdsError("It isn't running.");
  if (ad.zernio_ad_id) await setMetaStatus(ad.zernio_ad_id, "paused");
  await db().from("studio_ads").update({ status: "stopped", stop_reason: "Stopped by the business" }).eq("id", ad.id);
}

// ── Every few minutes ─────────────────────────────────────────────────────

/** The Zernio id of Aming's newest ad with this name (made in the last day), or null. */
async function findMetaAd(accountId: string, name: string): Promise<string | null> {
  const r = await call<{ ads?: { _id: string; name?: string; createdAt?: string }[] }>("GET", `/ads?accountId=${encodeURIComponent(accountId)}&limit=50`).catch(() => null);
  const day = Date.now() - 86_400_000;
  const hit = (r?.ads ?? []).filter((a) => a.name === name && (!a.createdAt || new Date(a.createdAt).getTime() > day)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  return hit?._id ?? null;
}

type ZAd = { status?: string; reviewStatus?: string | null; metrics?: { spend?: number | string; impressions?: number | string; reach?: number | string; clicks?: number | string } };

/** Meta's state of the ad, in our words. */
function stateOf(z: ZAd, ours: AdStatus): AdStatus {
  if (z.reviewStatus === "rejected" || z.status === "rejected") return "rejected";
  if (ours === "paused" || ours === "stopped") return ours;
  if (z.status === "completed" || z.status === "cancelled") return "ended";
  if (z.status === "active") return "running";
  if (z.status === "pending_review" || z.reviewStatus === "in_review") return "in_review";
  return ours;
}

/**
 * Every 10 minutes (apps/client/instrumentation-node.ts): each live ad's
 * numbers and state from Meta; an ad that spent the limit with no message
 * stops; an ad whose days are over ends; and an ad that ended, stopped or was
 * rejected gives back its unspent money once its last spend is read.
 */
export async function runAdsRound(now = new Date()): Promise<void> {
  if (!zernioReady()) return;
  const { data } = await db().from("studio_ads").select("*").is("settled_at", null).not("status", "eq", "failed").limit(200).returns<AdRow[]>();
  if (!data?.length) return;
  const s = await adsSettings();
  const rate = await ugxPerUsd();
  // One ad read alone comes back without its numbers (2026-11-29); Zernio's list has them.
  const listed = new Map<string, ZAd>();
  if (s.zernioAccountId) {
    const r = await call<{ ads?: (ZAd & { _id: string })[] }>("GET", `/ads?accountId=${encodeURIComponent(s.zernioAccountId)}&limit=100`).catch((err) => {
      console.error("ads: listing Meta ads failed:", err);
      return null;
    });
    for (const a of r?.ads ?? []) listed.set(a._id, a);
  }
  for (const ad of data) {
    try {
      await followAd(ad, s, rate, now, listed);
    } catch (err) {
      console.error("ads: following an ad failed:", ad.id, err);
    }
  }
}

async function followAd(ad: AdRow, s: AdsSettings, rate: number, now: Date, listed: Map<string, ZAd>): Promise<void> {
  // A practice ad went nowhere and cost nothing: it only ends on its last day.
  if (ad.practice) {
    const over = isLive(ad.status) && now.getTime() > new Date(ad.ends_at).getTime();
    const done = !isLive(ad.status) || over;
    if (over) await db().from("studio_ads").update({ status: "ended" }).eq("id", ad.id);
    if (done) await db().from("studio_ads").update({ finished_at: ad.finished_at ?? now.toISOString(), settled_at: now.toISOString(), refunded: 0 }).eq("id", ad.id).is("settled_at", null);
    return;
  }
  // Waiting for its mobile money: given up after an hour (nothing was taken).
  if (ad.status === "awaiting_payment") {
    if (now.getTime() - new Date(ad.created_at).getTime() > 3_600_000) {
      await db().from("studio_ads").update({ status: "failed", stop_reason: "The mobile money payment didn't come through", settled_at: now.toISOString(), refunded: 0 }).eq("id", ad.id).eq("status", "awaiting_payment");
    }
    return;
  }
  let status: AdStatus = ad.status;
  let spend = Number(ad.spend);
  if (!ad.zernio_ad_id && s.zernioAccountId) {
    const studioName = (await studios.get(ad.tenant_id))?.name ?? "";
    const found = await findMetaAd(s.zernioAccountId, `${studioName} · ${ad.title}`.slice(0, 200));
    if (found) {
      ad.zernio_ad_id = found;
      await db().from("studio_ads").update({ zernio_ad_id: found }).eq("id", ad.id);
      // Stopped or paused here while Aming couldn't reach it: Meta stops too.
      if (ad.status === "stopped" || ad.status === "paused") await setMetaStatus(found, "paused").catch(() => {});
    }
  }
  if (ad.zernio_ad_id) {
    let z = listed.get(ad.zernio_ad_id);
    if (!z) {
      const r = await call<{ ad?: ZAd } & ZAd>("GET", `/ads/${encodeURIComponent(ad.zernio_ad_id)}`);
      z = r.ad ?? r;
    }
    // Meta's numbers live on the ad's analytics, not on the ad (its `metrics` came back empty: every
    // real ad read 0 spent, 0 seen, 0 taps while Meta was delivering, 2026-11-29).
    const a = await call<{ analytics?: { summary?: ZAd["metrics"] & { inlineLinkClicks?: number } } }>("GET", `/ads/${encodeURIComponent(ad.zernio_ad_id)}/analytics`);
    const sum = a.analytics?.summary;
    if (!sum) throw new Error(`ads: no analytics for ${ad.zernio_ad_id}`);
    const m = { ...sum, clicks: sum.inlineLinkClicks ?? sum.clicks };
    spend = toShillings(Number(m.spend ?? 0), s.currency, rate);
    status = stateOf(z, ad.status);
    await db()
      .from("studio_ads")
      .update({ spend, impressions: Math.round(Number(m.impressions ?? 0)), reach: Math.round(Number(m.reach ?? 0)), clicks: Math.round(Number(m.clicks ?? 0)), synced_at: now.toISOString(), status })
      .eq("id", ad.id);
  }
  const owner = (await studios.get(ad.tenant_id))?.ownerClientId;
  const say = (title: string, body: string) => (owner ? tell(owner, title, body).catch(() => {}) : Promise.resolve());

  if (status !== ad.status && status === "running") await say("Your ad is live", `"${ad.title}" passed Meta's review and is showing now.`);
  if (status !== ad.status && status === "rejected") await say("Meta rejected your ad", `"${ad.title}" wasn't approved. Your money is coming back to your Aming card.`);

  // Spent the limit, brought nobody: it stops.
  if (status === "running") {
    const leads = (await leadResults(ad.tenant_id, [ad.id])).get(ad.id)?.leads ?? 0;
    if (shouldAutoStop(spend, leads, s.autoStopUgx) && ad.zernio_ad_id) {
      await setMetaStatus(ad.zernio_ad_id, "paused");
      status = "stopped";
      await db().from("studio_ads").update({ status, stop_reason: `No messages after UGX ${spend.toLocaleString("en-UG")}` }).eq("id", ad.id);
      await say("Your ad stopped by itself", `"${ad.title}" spent UGX ${spend.toLocaleString("en-UG")} and nobody wrote to you, so it stopped. The rest of your money is coming back. Try another photo, text or area.`);
    }
  }

  // Its days are over.
  if (isLive(status) && now.getTime() > new Date(ad.ends_at).getTime()) {
    if (ad.zernio_ad_id && status !== "paused") await setMetaStatus(ad.zernio_ad_id, "paused").catch(() => {});
    status = "ended";
    await db().from("studio_ads").update({ status }).eq("id", ad.id);
  }

  const finished = status === "ended" || status === "stopped" || status === "rejected";
  if (!finished) return;
  const finishedAt = ad.finished_at ? new Date(ad.finished_at) : now;
  if (!ad.finished_at) await db().from("studio_ads").update({ finished_at: finishedAt.toISOString() }).eq("id", ad.id);
  // Settled once Meta's last spend is in (it reports a few hours late); a rejected ad spent nothing.
  if (status !== "rejected" && now.getTime() - finishedAt.getTime() < SETTLE_AFTER_MS) return;
  const back = adRefund({ budget: Number(ad.budget), fee: Number(ad.fee), charged: Number(ad.charged) }, status === "rejected" ? 0 : spend);
  const { data: done, error: backError } = await db().rpc("studio_ad_refund", { p_ad: ad.id, p_amount: back });
  if (backError) throw new Error(`ads: MONEY NOT RETURNED for ${ad.id} (UGX ${back}): ${backError.message}`);
  if (!done) return;
  const leads = (await leadResults(ad.tenant_id, [ad.id])).get(ad.id) ?? { leads: 0, booked: 0, paid: 0 };
  await say(
    status === "rejected" ? "Your ad money is back" : "Your ad finished",
    status === "rejected"
      ? `UGX ${back.toLocaleString("en-UG")} is back on your Aming card.`
      : `"${ad.title}": UGX ${spend.toLocaleString("en-UG")} spent, ${leads.leads} ${leads.leads === 1 ? "person" : "people"} wrote, ${leads.booked} booked.${back ? ` UGX ${back.toLocaleString("en-UG")} is back on your Aming card.` : ""}`,
  );
}

/** What My Business → Ads shows: the business's ads, whether it may start them (the owner pays), practice or real, and Pro (the Leads link is Pro-only). */
export async function adsPageData(c: { studio: Studio; access: { owner: boolean } }): Promise<{ ads: StudioAd[]; canStart: boolean; balance: number | null; feePercent: number; minDaily: number; pageName: string | null; practice: boolean; pro: boolean }> {
  const { amingCardBalance } = await import("@repo/lib/wallet/studio");
  const { isBeta } = await import("@repo/lib/beta/server");
  const owner = c.access.owner;
  const [s, list, balance, on, pro] = await Promise.all([adsSettings(), listAds(c.studio), owner ? amingCardBalance(c.studio.ownerClientId) : Promise.resolve(null), adsOn(c.studio.id), isBeta(c.studio.id)]);
  return { ads: list, canStart: owner, balance, feePercent: s.feePercent, minDaily: s.minDailyUgx, pageName: s.pageName, practice: !on, pro };
}

/** Every business's ads, newest first, for the boss (Dashboard → Ads). */
export async function allAds(): Promise<(Pick<StudioAd, "id" | "title" | "status" | "budget" | "spend" | "fee" | "practice" | "leads" | "booked" | "startsAt" | "endsAt" | "refunded"> & { business: string; tenantId: string })[]> {
  const { data, error } = await db().from("studio_ads").select("*, tenants(name)").order("created_at", { ascending: false }).limit(300).returns<(AdRow & { tenants: { name: string } | null })[]>();
  if (error) throw new Error(`ads: ${error.message}`);
  const byTenant = new Map<string, string[]>();
  for (const a of data) byTenant.set(a.tenant_id, [...(byTenant.get(a.tenant_id) ?? []), a.id]);
  const results = new Map<string, { leads: number; booked: number; paid: number }>();
  for (const [tenantId, ids] of byTenant) for (const [id, r] of await leadResults(tenantId, ids)) results.set(id, r);
  return data.map((a) => ({
    id: a.id,
    tenantId: a.tenant_id,
    business: a.tenants?.name ?? "Business",
    title: a.title,
    status: a.status,
    budget: Number(a.budget),
    spend: Number(a.spend),
    fee: Number(a.fee),
    practice: a.practice,
    leads: results.get(a.id)?.leads ?? 0,
    booked: results.get(a.id)?.booked ?? 0,
    startsAt: a.starts_at,
    endsAt: a.ends_at,
    refunded: a.refunded === null ? null : Number(a.refunded),
  }));
}
