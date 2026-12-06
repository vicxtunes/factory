import "server-only";

// Managed ads & leads (./core.ts): the business's one-tap opt-in and the Aming
// team's side in the factory admin. The team answers leads and runs ads for the
// business through the very modules the business would use itself
// (packages/lib/business-messages, packages/lib/ads) — spend still comes off the
// business's Aming card as usual (owner, 2026-12-04: keep the normal workflow).
// Gated with the rest of Social: adsShown() already needs Social + Messages.

import { isLive, type StudioAd } from "@repo/lib/ads/core";
import { adPhotos, adsOn, adsSettings, adsShown, createLinkAd, flyerAlbum, listAds, pauseAd, priceListData, startAd, stopAd, type NewAd, type PriceListData } from "@repo/lib/ads/server";
import { photos } from "@repo/lib/photos/server";
import type { UploadTicket } from "@repo/lib/photos/core";
import { alertTeam } from "@repo/lib/business-messages/alerts";
import type { LeadRow } from "@repo/lib/business-messages/core";
import { leadProgress, listLeads } from "@repo/lib/business-messages/leads";
import { send, setAssistantPaused, thread, type Viewer } from "@repo/lib/business-messages/server";
import type { BizThread } from "@repo/lib/business-messages/core";
import { notifyActor } from "@repo/lib/push/send";
import { studioScope, type Studio } from "@repo/lib/studios/core";
import { studios } from "@repo/lib/studios/server";
import { createAdminClient } from "@repo/lib/supabase/admin";

import { ManagedError, type ManagedBusiness } from "./core";

const db = () => createAdminClient();
const AMING = "Aming";

/** When the business handed its ads & leads to Aming, or null if it hasn't. */
export async function managedSince(tenantId: string): Promise<string | null> {
  const { data } = await db().from("tenants").select("managed_at").eq("id", tenantId).maybeSingle<{ managed_at: string | null }>();
  return data?.managed_at ?? null;
}

/** Whether the business can be offered the service: it already has ads & leads (Social + Messages). */
export async function managedAvailable(tenantId: string): Promise<boolean> {
  return adsShown(tenantId);
}

/** The owner hands the business's ads & leads to Aming, or takes them back. */
export async function setManaged(studio: Studio, byClientId: string, on: boolean): Promise<void> {
  if (!(await adsShown(studio.id))) throw new ManagedError("This isn't open for your business yet.");
  const wasOn = !!(await managedSince(studio.id));
  const { error } = await db()
    .from("tenants")
    .update(on ? { managed_at: new Date().toISOString(), managed_by: byClientId } : { managed_at: null })
    .eq("id", studio.id);
  if (error) throw new Error(`managed: ${error.message}`);
  if (on && !wasOn) await tellAmingTeam(studio.name);
}

/** Tells the Aming team (every boss) a business just handed over its ads & leads. */
async function tellAmingTeam(businessName: string): Promise<void> {
  const { data } = await db().from("profiles").select("id").eq("role", "boss").is("suspended_at", null).returns<{ id: string }[]>();
  const payload = { title: "A business wants managed ads & leads", body: `${businessName} handed its ads and leads to Aming. Start managing it in Managed ads & leads.`, url: "/dashboard/managed" };
  await Promise.all((data ?? []).map((b) => notifyActor({ type: "dashboard_user", id: b.id }, payload).catch(() => {})));
}

// ── The Aming team's side (factory, boss only) ──────────────────────────────

/** The business it manages, or a refusal: loaded for the team to act as. */
async function managed(tenantId: unknown): Promise<Studio> {
  if (typeof tenantId !== "string" || !/^[0-9a-f-]{36}$/.test(tenantId)) throw new ManagedError("That business isn't here.");
  if (!(await managedSince(tenantId))) throw new ManagedError("That business isn't managed by Aming.");
  const studio = await studios.get(tenantId);
  if (!studio) throw new ManagedError("That business isn't here.");
  return studio;
}

/** A team member acting as the business in its chats: their reply reads as "Aming" (the client sees the business's name). */
const asTeam = (studio: Studio, actorId: string): Viewer & { side: "business" } => ({ side: "business", studio, clientId: actorId, name: AMING });

/** Every business the Aming team manages, with what needs doing. */
export async function managedBusinesses(): Promise<ManagedBusiness[]> {
  const { data: tenants } = await db().from("tenants").select("id, name, managed_at").not("managed_at", "is", null).returns<{ id: string; name: string; managed_at: string }[]>();
  if (!tenants?.length) return [];
  const ids = tenants.map((t) => t.id);
  const [leads, ads] = await Promise.all([
    db().from("business_leads").select("tenant_id, chat_id, lost_at").in("tenant_id", ids).is("lost_at", null).returns<{ tenant_id: string; chat_id: string; lost_at: string | null }[]>(),
    db().from("studio_ads").select("tenant_id, status").in("tenant_id", ids).returns<{ tenant_id: string; status: StudioAd["status"] }[]>(),
  ]);
  const chatIds = [...new Set((leads.data ?? []).map((l) => l.chat_id))];
  const { data: chats } = chatIds.length
    ? await db().from("business_chats").select("id, last_from, last_message_at, business_read_at").in("id", chatIds).returns<{ id: string; last_from: string | null; last_message_at: string | null; business_read_at: string | null }[]>()
    : { data: [] as { id: string; last_from: string | null; last_message_at: string | null; business_read_at: string | null }[] };
  const chat = new Map((chats ?? []).map((c) => [c.id, c]));
  const waits = (chatId: string) => {
    const c = chat.get(chatId);
    return !!c && c.last_from === "customer" && !!c.last_message_at && (!c.business_read_at || c.last_message_at > c.business_read_at);
  };
  return tenants
    .map((t) => {
      const mine = (leads.data ?? []).filter((l) => l.tenant_id === t.id);
      return {
        tenantId: t.id,
        name: t.name,
        since: t.managed_at,
        openLeads: mine.length,
        waiting: mine.filter((l) => waits(l.chat_id)).length,
        liveAds: (ads.data ?? []).filter((a) => a.tenant_id === t.id && isLive(a.status)).length,
      };
    })
    .sort((a, b) => b.waiting - a.waiting || b.openLeads - a.openLeads);
}

/** One managed business's leads and ads, for the team to work on. */
export async function managedDetail(tenantId: unknown): Promise<{ studio: Studio; leads: LeadRow[]; ads: StudioAd[]; pro: boolean }> {
  const studio = await managed(tenantId);
  const { proStatus } = await import("@repo/lib/pro/server");
  const { isPro } = await import("@repo/lib/pro/core");
  const [leads, ads, pro] = await Promise.all([listLeads(asTeam(studio, studio.id)), listAds(studio), proStatus(studio.id).then(isPro)]);
  return { studio, leads, ads, pro };
}

/** A lead's chat, read as the business. */
export async function managedThread(tenantId: unknown, chatId: unknown, before?: unknown): Promise<BizThread> {
  const studio = await managed(tenantId);
  return thread(asTeam(studio, studio.id), chatId, before);
}

/** The team answers a lead's chat as the business. */
export async function managedReply(tenantId: unknown, chatId: unknown, body: unknown, actorId: string): Promise<void> {
  const studio = await managed(tenantId);
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) throw new ManagedError("Write a reply.");
  await send(asTeam(studio, actorId), chatId, { body: text });
}

/** The team hands a chat to Alexis, or takes it back. */
export async function managedSetAssistant(tenantId: unknown, chatId: unknown, paused: boolean): Promise<void> {
  const studio = await managed(tenantId);
  await setAssistantPaused(asTeam(studio, studio.id), chatId, paused);
}

/** Ad controls for the team: pause/resume and stop run the business's own ad money rules. */
export async function managedPauseAd(tenantId: unknown, adId: unknown, paused: boolean): Promise<void> {
  await pauseAd(await managed(tenantId), adId, paused);
}

export async function managedStopAd(tenantId: unknown, adId: unknown): Promise<void> {
  await stopAd(await managed(tenantId), adId);
}

/** What the team needs to start an ad for the business: its photos, services, the money rules and card balance. */
export interface ManagedAdSetup {
  albums: Awaited<ReturnType<typeof adPhotos>>;
  services: { slug: string; name: string }[];
  feePercent: number;
  minDaily: number;
  pageName: string | null;
  /** Aming's ad account isn't connected: a practice ad (nothing goes to Meta, no money moves). */
  practice: boolean;
  /** The owner's Aming card, where the ad is paid from; null if there's no owner. */
  balance: number | null;
  /** The business has Pro: its ads get a Leads link (external, off-Meta) too. */
  pro: boolean;
}

export async function managedAdSetup(tenantId: unknown): Promise<ManagedAdSetup> {
  const studio = await managed(tenantId);
  const { offerings } = await import("@repo/lib/offerings/server");
  const { amingCardBalance } = await import("@repo/lib/wallet/studio");
  const { proStatus } = await import("@repo/lib/pro/server");
  const { isPro } = await import("@repo/lib/pro/core");
  const [s, albums, cats, on, balance, pro] = await Promise.all([
    adsSettings(),
    adPhotos(studio),
    offerings.showroom(studioScope(studio), "service"),
    adsOn(studio.id),
    studio.ownerClientId ? amingCardBalance(studio.ownerClientId) : Promise.resolve(null),
    proStatus(studio.id).then(isPro),
  ]);
  return {
    albums,
    services: cats.flatMap((c) => c.services.map((x) => ({ slug: x.slug, name: x.name }))),
    feePercent: s.feePercent,
    minDaily: s.minDailyUgx,
    pageName: s.pageName,
    practice: !on,
    balance,
    pro,
  };
}

/** The team starts an ad for the business, paid from its Aming card as usual (owner, 2026-12-04: keep the normal workflow). */
export async function managedStartAd(tenantId: unknown, input: NewAd, actor: { id: string; name: string }): Promise<{ id: string; awaitingPayment: boolean; total: number }> {
  const studio = await managed(tenantId);
  return startAd(studio, actor, { ...input, pay: "card" });
}

/** A link ad for the business, to promote off Facebook (TikTok, a bio): no money, nothing to Meta. */
export async function managedCreateLinkAd(tenantId: unknown, input: { serviceSlug: string | null; title: string; body: string; albumId: string; photoId: string }, actor: { id: string; name: string }): Promise<{ id: string; link: string }> {
  const studio = await managed(tenantId);
  return createLinkAd(studio, actor, input);
}

// ── Ad templates for the business (the price-list flyer) ────────────────────
// The team makes the same flyer the business would (packages/ui/ads/PriceListDesigner),
// built from the business's services and photos, saved into its "Ad flyers" album.

/** The business's services, packages and logo, for the price-list flyer. */
export async function managedPriceList(tenantId: unknown): Promise<PriceListData> {
  return priceListData(await managed(tenantId));
}

/** The business's album photos, for a flyer when its service has none of its own. */
export async function managedFlyerPhotos(tenantId: unknown): Promise<Awaited<ReturnType<typeof adPhotos>>> {
  return adPhotos(await managed(tenantId));
}

/** The business's private "Ad flyers" album, where a flyer used as an ad is saved. */
export async function managedFlyerAlbum(tenantId: unknown): Promise<string> {
  return flyerAlbum(await managed(tenantId));
}

/** Upload links for the flyer into the business's album (scoped to the business, so a foreign album is "not found"). */
export async function managedStartUpload(tenantId: unknown, albumId: string, files: { largeBytes: number; thumbBytes: number }[]): Promise<UploadTicket[]> {
  return photos.startUpload(studioScope(await managed(tenantId)), albumId, files);
}

/** After the browser uploaded the flyer: record it on the business. */
export async function managedConfirmUpload(tenantId: unknown, input: { albumId: string; photoId: string; width: number; height: number; caption: string | null }): Promise<void> {
  await photos.confirmUpload(studioScope(await managed(tenantId)), input);
}

// ── The handback (every few minutes, apps/client/instrumentation-node.ts) ────

/**
 * Managed leads that have booked or paid: the business is told once it has a
 * new client from its managed ads (owner, 2026-12-04: "give them clients").
 * A managed lead is one started since the business was handed over.
 */
export async function runManagedRound(): Promise<void> {
  const { data: tenants } = await db().from("tenants").select("id, managed_at").not("managed_at", "is", null).returns<{ id: string; managed_at: string }[]>();
  for (const t of tenants ?? []) {
    try {
      await handBack(t.id, t.managed_at);
    } catch (err) {
      console.error("managed: handback failed:", t.id, err);
    }
  }
}

async function handBack(tenantId: string, since: string): Promise<void> {
  const { data: leads } = await db()
    .from("business_leads")
    .select("id, customer_id")
    .eq("tenant_id", tenantId)
    .gte("created_at", since)
    .is("lost_at", null)
    .is("handback_at", null)
    .limit(500)
    .returns<{ id: string; customer_id: string }[]>();
  if (!leads?.length) return;
  const progress = await leadProgress(tenantId, leads.map((l) => l.id));
  const won = leads.filter((l) => ["booked", "paid"].includes(progress.get(l.id) ?? ""));
  if (!won.length) return;
  const studio = await studios.get(tenantId);
  if (!studio) return;
  const { data: people } = await db().from("customers").select("id, name").in("id", won.map((l) => l.customer_id)).returns<{ id: string; name: string }[]>();
  const nameOf = new Map((people ?? []).map((p) => [p.id, p.name]));
  for (const l of won) {
    // Claim it so only one round tells the business.
    const { data: claimed } = await db().from("business_leads").update({ handback_at: new Date().toISOString() }).eq("id", l.id).is("handback_at", null).select("id").maybeSingle();
    if (!claimed) continue;
    const who = nameOf.get(l.customer_id) ?? "A client";
    try {
      await alertTeam(studio, { title: "New client from your managed ads", body: `${who} booked after Aming's team handled your ad and chat. They're now your client.`, url: "/studio/leads", button: "See your leads" });
    } catch (err) {
      // Telling the business failed: give the claim back so a later round retries it.
      await db().from("business_leads").update({ handback_at: null }).eq("id", l.id);
      console.error("managed: handback alert failed, retrying later:", l.id, err);
    }
  }
}
