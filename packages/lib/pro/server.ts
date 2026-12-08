import "server-only";

// Pro's database side (supabase/migrations/20270122100000_studio_pro.sql) and
// its daily round: reminders before a Pro month or the trial ends, renewing
// from the card, and telling the owner when it ended.

import { createAdminClient } from "@repo/lib/supabase/admin";
import { notifyActor } from "@repo/lib/push/send";
import { clientPath, clientUrl } from "@repo/lib/client-portal/paths";

import { effectiveTier, planTotal, PLAN_TIERS, ProError, proPageSchema, templateSchema, TRIAL_DAYS, type PageTemplate, type PlanInterval, type PlanPrices, type ProPage, type ProStatus, type Tier } from "./core";

const db = () => createAdminClient();
const PAGE = "/studio/pro";

function fail(what: string, error: { message: string }): never {
  if (error.message.includes("PRO:not_for_sale")) throw new ProError("Pro isn't on sale right now. Ask Aming.");
  if (error.message.includes("tenants_custom_domain_key")) throw new ProError("Another business has asked for that domain. If it's yours, talk to Aming.");
  if (error.message.includes("PRO:price_changed")) throw new ProError("Pro's price just changed. Close this and look again.");
  if (error.message.includes("PRO:too_far")) throw new ProError("You've already paid two months ahead. Pay again nearer the time.");
  if (error.message.includes("WALLET:insufficient_funds")) throw new ProError("There isn't enough on your Aming card. Pay with MTN or Airtel, or add money to it.");
  throw new Error(`Could not ${what}: ${error.message}`);
}

interface Row {
  plan: Tier;
  plan_interval: PlanInterval | null;
  pro_until: string | null;
  pro_trial_until: string | null;
  pro_auto_renew: boolean;
  page_template: string;
  custom_domain: string | null;
  custom_domain_status: "asked" | "live" | null;
}

const PLAN_COLUMNS = "plan, plan_interval, pro_until, pro_trial_until, pro_auto_renew, page_template, custom_domain, custom_domain_status";

const toStatus = (r: Row): ProStatus => ({
  plan: PLAN_TIERS.includes(r.plan) ? r.plan : "free",
  interval: r.plan_interval,
  until: r.pro_until,
  trialUntil: r.pro_trial_until,
  autoRenew: r.pro_auto_renew,
  // A look since taken away shows as Classic.
  template: templateSchema.safeParse(r.page_template).data ?? "classic",
  domain: r.custom_domain ? { name: r.custom_domain, live: r.custom_domain_status === "live" } : null,
});

export async function proStatus(tenantId: string): Promise<ProStatus> {
  const { data, error } = await db().from("tenants").select(PLAN_COLUMNS).eq("id", tenantId).single<Row>();
  if (error) fail("read Pro", error);
  return toStatus(data);
}

/**
 * The tier a business actually gets right now — the single gate for every
 * feature. The beta flag (packages/lib/beta) is an early-access override that
 * grants Pro-level access; otherwise it's the paid tier while the plan lasts,
 * and Free once it ends. One query (plan, pro_until, beta).
 */
export async function tierOf(tenantId: string, now = new Date()): Promise<Tier> {
  const { data, error } = await db().from("tenants").select("plan, pro_until, beta").eq("id", tenantId).single<{ plan: Tier; pro_until: string | null; beta: boolean }>();
  if (error) fail("read the plan", error);
  return effectiveTier({ plan: PLAN_TIERS.includes(data.plan) ? data.plan : "free", until: data.pro_until }, { beta: data.beta === true }, now);
}

export async function planPrices(): Promise<PlanPrices> {
  const { data, error } = await db().from("plan_pricing").select("tier, interval, price").returns<{ tier: Exclude<Tier, "free">; interval: PlanInterval; price: number | string }[]>();
  if (error) fail("read plan prices", error);
  const out: PlanPrices = { basic: { monthly: null, annual: null }, pro: { monthly: null, annual: null } };
  for (const r of data ?? []) if (out[r.tier]) out[r.tier][r.interval] = Number(r.price);
  return out;
}

export async function setPlanPrice(tier: Exclude<Tier, "free">, interval: PlanInterval, price: number | null): Promise<void> {
  const { error } = await db().rpc("plan_price_set", { p_tier: tier, p_interval: interval, p_price: price });
  if (error) fail("save the plan price", error);
}

/** Buy or renew a plan from the owner's Aming card, at the price the buyer saw. Returns the new end. */
export async function buyPlan(tenantId: string, tier: Exclude<Tier, "free">, interval: PlanInterval, amount: number, opts: { auto: boolean; renew: boolean; actorId: string; actorName: string }): Promise<string> {
  const { data, error } = await db().rpc("plan_buy", {
    p_tenant: tenantId,
    p_tier: tier,
    p_interval: interval,
    p_amount: amount,
    p_renew: opts.renew,
    p_auto: opts.auto,
    p_actor_id: opts.actorId,
    p_actor_name: opts.actorName,
  });
  if (error) fail("pay for the plan", error);
  return data as string;
}

/**
 * The owner starts their business's one free Pro trial (opt-in, no card): Pro
 * for TRIAL_DAYS from now. Guarded in the query so it runs once — only while
 * the business has never had a plan and never used the trial — so a double tap
 * or a stale page can't restart the clock. Returns the trial's end.
 */
export async function startTrial(tenantId: string): Promise<string> {
  const until = new Date(Date.now() + TRIAL_DAYS * 86_400_000).toISOString();
  const { data, error } = await db()
    .from("tenants")
    .update({ plan: "pro", plan_interval: "monthly", pro_until: until, pro_trial_until: until })
    .eq("id", tenantId)
    .is("pro_until", null)
    .is("pro_trial_until", null)
    .select("id");
  if (error) fail("start the trial", error);
  if (!data?.length) throw new ProError("Your free Pro trial has already been used.");
  return until;
}

// ---- Own domain (Pro) ----

/** The owner asks for their domain (or changes it): Aming connects it. */
export async function askDomain(tenantId: string, domain: string): Promise<void> {
  const { error } = await db()
    .from("tenants")
    .update({ custom_domain: domain, custom_domain_status: "asked", custom_domain_at: new Date().toISOString() })
    .eq("id", tenantId);
  if (error) fail("save the domain", error);
}

export async function dropDomain(tenantId: string): Promise<void> {
  const { error } = await db().from("tenants").update({ custom_domain: null, custom_domain_status: null, custom_domain_at: null }).eq("id", tenantId);
  if (error) fail("remove the domain", error);
}

/** Aming has connected it (or takes it off). */
export async function setDomainLive(tenantId: string, live: boolean): Promise<void> {
  const { error } = await db().from("tenants").update({ custom_domain_status: live ? "live" : "asked" }).eq("id", tenantId).not("custom_domain", "is", null);
  if (error) fail("change the domain", error);
}

export interface DomainRequest {
  tenantId: string;
  business: string;
  domain: string;
  live: boolean;
  at: string;
  pro: boolean;
}

/** Every business's domain, asked first (the boss's list). */
export async function domainRequests(): Promise<DomainRequest[]> {
  const { data, error } = await db()
    .from("tenants")
    .select("id, name, custom_domain, custom_domain_status, custom_domain_at, pro_until")
    .not("custom_domain", "is", null)
    .order("custom_domain_at", { ascending: false })
    .returns<{ id: string; name: string; custom_domain: string; custom_domain_status: string; custom_domain_at: string; pro_until: string | null }[]>();
  if (error) fail("read the domains", error);
  const now = Date.now();
  return data
    .map((r) => ({ tenantId: r.id, business: r.name, domain: r.custom_domain, live: r.custom_domain_status === "live", at: r.custom_domain_at, pro: !!r.pro_until && new Date(r.pro_until).getTime() > now }))
    .sort((a, b) => Number(a.live) - Number(b.live));
}

/** The business page a live own domain shows (only while it has Pro), or null. */
export async function slugForDomain(host: string): Promise<string | null> {
  const { data, error } = await db()
    .from("tenants")
    .select("id, pro_until")
    .eq("custom_domain", host)
    .eq("custom_domain_status", "live")
    .maybeSingle<{ id: string; pro_until: string | null }>();
  if (error) fail("find the domain's business", error);
  if (!data?.pro_until || new Date(data.pro_until) <= new Date()) return null;
  const { data: slug, error: e2 } = await db().from("studio_slugs").select("slug").eq("tenant_id", data.id).eq("is_current", true).maybeSingle<{ slug: string }>();
  if (e2) fail("find the domain's page", e2);
  return slug?.slug ?? null;
}

/** The pricing page's words (supabase/migrations/20270123100000_pro_pricing_page.sql). */
export async function proPage(): Promise<ProPage> {
  const { data, error } = await db().from("pro_page").select("headline, blurb, features").single<ProPage>();
  if (error) fail("read the pricing page", error);
  return proPageSchema.parse(data);
}

export async function setProPage(page: ProPage): Promise<void> {
  const { error } = await db().from("pro_page").update({ ...page, updated_at: new Date().toISOString() }).eq("id", true);
  if (error) fail("save the pricing page", error);
}

export async function setAutoRenew(tenantId: string, on: boolean): Promise<void> {
  const { error } = await db().from("tenants").update({ pro_auto_renew: on }).eq("id", tenantId);
  if (error) fail("change renewing", error);
}

export async function setPageTemplate(tenantId: string, template: PageTemplate): Promise<void> {
  const { error } = await db().from("tenants").update({ page_template: template }).eq("id", tenantId);
  if (error) fail("change the page's look", error);
}

/** One plan charge in a business's history (its Usage & billing page). */
export interface PlanPayment {
  at: string;
  plan: Tier;
  interval: PlanInterval | null;
  amount: number;
  /** Charged by the auto-renew round, not a person. */
  auto: boolean;
}

/** A business's recent plan charges, newest first. */
export async function planPayments(tenantId: string, limit = 12): Promise<PlanPayment[]> {
  const { data, error } = await db()
    .from("pro_payments")
    .select("amount, starts_at, auto, plan, plan_interval")
    .eq("tenant_id", tenantId)
    .order("starts_at", { ascending: false })
    .limit(limit)
    .returns<{ amount: number | string; starts_at: string; auto: boolean; plan: Tier | null; plan_interval: PlanInterval | null }[]>();
  if (error) fail("read payments", error);
  return (data ?? []).map((r) => ({ at: r.starts_at, plan: r.plan ?? "pro", interval: r.plan_interval, amount: Number(r.amount), auto: r.auto }));
}

/** How many businesses are on each paid tier now (the boss's Studios page). */
export async function planCounts(): Promise<Record<Exclude<Tier, "free">, number>> {
  const { data, error } = await db().from("tenants").select("plan").not("owner_client_id", "is", null).gt("pro_until", new Date().toISOString()).returns<{ plan: Tier }[]>();
  if (error) fail("count plans", error);
  const out = { basic: 0, pro: 0 };
  for (const r of data) if (r.plan === "basic" || r.plan === "pro") out[r.plan] += 1;
  return out;
}

// ---- The round (apps/client instrumentation-node.ts) ----

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Kampala" });
const ugx = (n: number) => `UGX ${n.toLocaleString("en-UG")}`;

/** The owner hears it as a push and in their Aming chat, linking to Pro & page look. Best effort. */
export async function tell(clientId: string, title: string, body: string): Promise<void> {
  await notifyActor({ type: "client", id: clientId }, { title, body, url: clientPath(PAGE) });
  try {
    const { postAmingNotice } = await import("@repo/lib/chat/aming");
    await postAmingNotice(clientId, `${title}\n${body}\n${clientUrl(PAGE)}`);
  } catch (err) {
    console.error("pro: aming chat notice failed:", clientId, err);
  }
}

interface RoundRow extends Row {
  id: string;
  name: string;
  owner_client_id: string;
  pro_notice: string | null;
}

/**
 * Every few minutes: 3 days before a paid plan ends, a reminder; when it ends,
 * a renewal from the card if it renews by itself (the same tier and interval,
 * at today's price), else (or if the card is short) a note that the business
 * is back to Free. Each notice once per period. A period that ended over a
 * week ago is left alone.
 */
export async function runProRound(now = new Date()): Promise<void> {
  const soon = new Date(now.getTime() + 3 * 86_400_000).toISOString();
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const { data, error } = await db()
    .from("tenants")
    .select("id, name, owner_client_id, plan, plan_interval, pro_until, pro_trial_until, pro_auto_renew, page_template, pro_notice")
    .not("owner_client_id", "is", null)
    .eq("status", "active")
    .gt("pro_until", weekAgo)
    .lte("pro_until", soon)
    .returns<RoundRow[]>();
  if (error) fail("read the plan round", error);
  if (!data.length) return;
  const prices = await planPrices();

  for (const r of data) {
    const until = r.pro_until!;
    const trial = !!r.pro_trial_until && new Date(until).getTime() <= new Date(r.pro_trial_until).getTime();
    const ended = new Date(until) <= now;
    // A live paid period is always Basic or Pro (never Free); the trial is a Pro trial.
    const tier: Exclude<Tier, "free"> = r.plan === "basic" ? "basic" : "pro";
    const interval: PlanInterval = r.plan_interval ?? "monthly";
    const perMonth = prices[tier]?.[interval] ?? null;
    const amount = perMonth != null ? planTotal(perMonth, interval) : null;
    const label = tier === "pro" ? "Pro" : "Basic";
    const periodWord = interval === "annual" ? "year" : "month";
    const note = (kind: string) => `${kind}:${until}`;
    const mark = async (kind: string) => {
      const { error: e } = await db().from("tenants").update({ pro_notice: note(kind) }).eq("id", r.id).eq("pro_until", until);
      if (e) console.error("plan: marking notice failed:", r.id, e);
    };

    if (!ended) {
      if (r.pro_notice === note("reminder")) continue;
      await mark("reminder");
      const what = trial ? "Your free Pro trial" : `Your ${label} ${periodWord}`;
      const body =
        r.pro_auto_renew && amount
          ? `${what} ends ${day(until)}. It renews by itself for ${ugx(amount)} from your Aming card: keep that much on it, or pay with MTN or Airtel on your plan.`
          : `${what} ends ${day(until)}. ${amount ? `Keep ${label} for ${ugx(amount)} a ${periodWord}.` : ""} After that your business goes back to Free.`;
      await tell(r.owner_client_id, trial ? "Pro trial ending soon" : `${label} ending soon`, body.trim());
      continue;
    }

    if (r.pro_notice === note("ended")) continue;
    if (r.pro_auto_renew && amount) {
      try {
        const next = await buyPlan(r.id, tier, interval, amount, { auto: true, renew: true, actorId: "system", actorName: "Renewed by itself" });
        await tell(r.owner_client_id, `${label} renewed`, `${ugx(amount)} was taken from your Aming card. ${label} is on until ${day(next)}.`);
        continue;
      } catch (err) {
        if (!(err instanceof ProError)) {
          console.error("plan: renewing failed:", r.id, err);
          continue;
        }
        await mark("ended");
        await tell(r.owner_client_id, `${label} couldn't renew`, `${err.message} Your business is back to Free until you pick a plan on your plan page.`);
        continue;
      }
    }
    await mark("ended");
    await tell(r.owner_client_id, `${label} has ended`, "Your business is back to Free: the Classic look, your own domain off, social media and ads paused, and 2 GB plus any space you bought. Nothing was deleted — pick a plan to bring it all back.");
  }
}

