// Pro for businesses (owner, 2026-11-22): page looks sold in a monthly plan.
// Pure; safe on client and server. The money and dates live in the database
// (supabase/migrations/20270122100000_studio_pro.sql).

import { z } from "zod";

import { AppError } from "@repo/lib/kernel/core";

export class ProError extends AppError {}

/** The looks a business's public page can have. Classic is free; the rest need Pro. A new look: add it here and in apps/client [slug]/page.tsx. */
export const PAGE_TEMPLATES = [
  {
    id: "classic",
    name: "Classic",
    pro: false,
    summary: "A photo banner, how to reach you, and your services, products and albums in tabs.",
    /** A real business's page in this look (apps/client/public/looks), for the pricing page. */
    screenshot: "/looks/classic.jpg",
  },
  {
    id: "showcase",
    name: "Showcase",
    pro: true,
    summary: "Your photos full page with your logo in white, your services as big cards, your social pages and a full footer.",
    screenshot: "/looks/showcase.jpg",
  },
] as const;

export type PageTemplate = (typeof PAGE_TEMPLATES)[number]["id"];

/** The three business plans, each a step up (migration 20270215100000). */
export const PLAN_TIERS = ["free", "basic", "pro"] as const;
export type Tier = (typeof PLAN_TIERS)[number];

/** How a paid plan is billed: a month, or a year at a lower per-month rate. */
export type PlanInterval = "monthly" | "annual";

const TIER_RANK: Record<Tier, number> = { free: 0, basic: 1, pro: 2 };

/** Whether `tier` is `min` or higher (pro ≥ basic ≥ free). */
export const atLeast = (tier: Tier, min: Tier) => TIER_RANK[tier] >= TIER_RANK[min];

/** Space each tier gets (GB), on top of any bought — mirrors tenant_space_bytes. */
export const TIER_SPACE_GB: Record<Tier, number> = { free: 2, basic: 10, pro: 50 };

/**
 * The tier a business actually gets right now: the beta flag grants Pro-level
 * access as an early-access override; otherwise the paid tier while the plan is
 * live, falling back to Free once it ends. The single source of truth for
 * every feature gate.
 */
export function effectiveTier(s: Pick<ProStatus, "plan" | "until">, opts?: { beta?: boolean }, now = new Date()): Tier {
  if (opts?.beta) return "pro";
  return !!s.until && new Date(s.until) > now ? s.plan : "free";
}

/** What Free gives, for the pricing page (Classic page + catalog; no management workspace). */
export const FREE_FEATURES: string[] = ["Your public page in the Classic look", "Packages & services, and Aming products", "Your public links and social-media links", "2 GB of space"];

/** Each paid tier's features, for the pricing page (cumulative: Pro includes Basic). */
export const TIER_FEATURES: Record<Exclude<Tier, "free">, string[]> = {
  basic: ["Studio Management — clients, bookings, projects, tasks, accounting", "Business documents — invoices & quotations", "AI chat bot for simple questions about your business", "10 GB of space"],
  pro: ["Social media management", "Ads management & ad designs", "Every page look", "Teams", "Agentic AI — your business manager", "Your own domain", "50 GB of space"],
};

/** What a plan costs to buy at `perMonth` for an interval: a month, or a year upfront (×12). Mirrors plan_buy. */
export const planTotal = (perMonth: number, interval: PlanInterval): number => (interval === "annual" ? perMonth * 12 : perMonth);

/** Each paid tier's per-month price, by interval (null: that tier+interval isn't on sale). */
export type PlanPrices = Record<Exclude<Tier, "free">, Record<PlanInterval, number | null>>;

/** A business's plan as it stands. */
export interface ProStatus {
  /** The tier it chose; the one it gets only while `until` is in the future (see effectiveTier). */
  plan: Tier;
  /** How the current plan is billed, or null when Free. */
  interval: PlanInterval | null;
  /** Pro until then (ISO); null if it never had it. */
  until: string | null;
  /** The free trial's end, to tell a trial from a paid month. */
  trialUntil: string | null;
  /** Pays the next month from the card by itself. */
  autoRenew: boolean;
  /** The look it chose (what shows only while it may use it: see shownTemplate). */
  template: PageTemplate;
  /** Its own domain (Pro): asked for, or live. */
  domain: { name: string; live: boolean } | null;
}


export const isPro = (s: Pick<ProStatus, "until">, now = new Date()) => !!s.until && new Date(s.until) > now;

/** On the free trial: Pro, and not yet past the trial's end. */
export const onTrial = (s: Pick<ProStatus, "until" | "trialUntil">, now = new Date()) =>
  isPro(s, now) && !!s.trialUntil && new Date(s.until!).getTime() <= new Date(s.trialUntil).getTime();

/** How long the free Pro trial lasts once the owner starts it. */
export const TRIAL_DAYS = 14;

/**
 * A business that may still start its one free Pro trial: it has never had a
 * plan (`until` null) and never used the trial (`trialUntil` null). The trial
 * is opt-in — the clock only runs once the owner taps Try Pro — so a business
 * that never started it isn't counted down. Used once; `trialUntil` stays set
 * afterwards, so the offer never comes back.
 */
export const canStartTrial = (s: Pick<ProStatus, "until" | "trialUntil">) => !s.until && !s.trialUntil;

export const templateOf = (id: string) => PAGE_TEMPLATES.find((t) => t.id === id) ?? PAGE_TEMPLATES[0];

/** Whether a business on this tier may show this look: free looks always, a Pro look only on Pro (every look is Pro's). */
export const mayUse = (tier: Tier, template: PageTemplate) => !templateOf(template).pro || tier === "pro";

/** The look the public page shows: the chosen one, or Classic once the tier may no longer use it. */
export function shownTemplate(tier: Tier, template: PageTemplate): PageTemplate {
  return mayUse(tier, template) ? template : "classic";
}

/** Space a free business has, and with Pro (supabase/migrations/20270124100000_pro_offer.sql). */
export const FREE_SPACE_GB = 2;
export const PRO_SPACE_GB = 50;

/** An own domain as typed ("https://www.Salon.com/" → "www.salon.com"), or null if it isn't one. */
export function cleanDomain(input: string): string | null {
  const d = input.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "");
  return /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(d) && d.length <= 253 ? d : null;
}

/** Where an own domain's DNS must point (the server: memory hosting-digitalocean). */
export const SERVER_IP = "46.101.15.110";

/** Aming's own addresses: never someone's domain. */
export const isAmingDomain = (d: string) => /(^|\.)(amingspace\.com|amingltd\.com|localhost)$/.test(d);

export const domainSchema = z
  .string()
  .max(260)
  .transform((v, ctx) => {
    const d = cleanDomain(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message: "That isn't a web address. Type it like yourbusiness.com" });
      return z.NEVER;
    }
    if (isAmingDomain(d)) {
      ctx.addIssue({ code: "custom", message: "That's Aming's own address. Type the domain you bought." });
      return z.NEVER;
    }
    return d;
  });


export const templateSchema = z.enum(PAGE_TEMPLATES.map((t) => t.id) as [PageTemplate, ...PageTemplate[]], "That look doesn't exist.");

/** Buying a plan: which tier and interval, the price the buyer saw, and whether to auto-renew. */
export const buyPlanSchema = z.object({
  tier: z.enum(["basic", "pro"], "Choose a plan."),
  interval: z.enum(["monthly", "annual"], "Choose monthly or yearly."),
  amount: z.number().int().positive(),
  autoRenew: z.boolean(),
});


export const proPriceSchema = z.number("Enter the price.").int("Enter a whole number of shillings.").positive("Enter the price.").max(10_000_000, "That's too much.").nullable();

/** The boss sets one tier+interval's price; null takes it off sale. */
export const planPriceSchema = z.object({
  tier: z.enum(["basic", "pro"]),
  interval: z.enum(["monthly", "annual"]),
  price: proPriceSchema,
});

/** The public pricing page's words, set by the boss (the price is apart: pro_pricing). */
export const proPageSchema = z.object({
  headline: z.string().trim().min(3, "Write a headline.").max(80, "Keep the headline under 80 letters."),
  blurb: z.string().trim().max(300, "Keep it under 300 letters."),
  features: z
    .array(z.object({ text: z.string().trim().min(2, "A line is empty.").max(120, "Keep each line under 120 letters."), free: z.boolean() }))
    .min(1, "Add at least one line.")
    .max(20, "Up to 20 lines."),
});

export type ProPage = z.infer<typeof proPageSchema>;
