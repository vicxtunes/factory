"use client";

import Link from "next/link";
import { useState } from "react";

import { formatIn } from "@repo/lib/currency/format";
import { FREE_FEATURES, planTotal, TIER_FEATURES, type PlanInterval, type PlanPrices } from "@repo/lib/pro/core";
import type { Currency } from "@repo/lib/types";

const START = "/?signin=new";
/** Where "Get Basic/Pro" goes. The plan is chosen inside the business, so a signed-out visitor signs in first and is then sent straight to the plan page (not dumped on the dashboard). */
const PLAN_PAGE = "/studio/pro";

/**
 * A UGX amount in the chosen currency. The base currency is exact; the rest
 * are converted at their stored rate for reference and marked approximate
 * (businesses are charged in the base currency).
 */
function money(ugx: number, currency: Currency): string {
  const shown = formatIn(ugx, currency);
  return currency.is_base ? shown : `≈ ${shown}`;
}

/**
 * Free, Basic and Pro side by side, with a monthly/yearly toggle and a currency
 * view (the public pricing page). The currencies are the boss's active ones
 * (dashboard → currency manager), so adding one there adds it here too.
 */
export function PricingPlans({ prices, currencies, signedIn }: { prices: PlanPrices; currencies: Currency[]; signedIn: boolean }) {
  const base = currencies.find((c) => c.is_base) ?? currencies[0];
  const [interval, setInterval] = useState<PlanInterval>("monthly");
  const [code, setCode] = useState<string>(base?.code ?? "UGX");
  const currency = currencies.find((c) => c.code === code) ?? base;
  // Keep the visitor's intent through sign-in: come back to the plan page once in, instead of landing on the home dashboard.
  const planHref = signedIn ? PLAN_PAGE : `/?signin=new&next=${encodeURIComponent(PLAN_PAGE)}`;

  return (
    <>
      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        <div className="inline-flex rounded-full border border-border bg-surface p-1 text-sm">
          {(["monthly", "annual"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={interval === v}
              onClick={() => setInterval(v)}
              className={`min-h-10 rounded-full px-4 font-medium transition-colors ${interval === v ? "bg-brand-500 text-white" : "text-muted hover:text-foreground"}`}
            >
              {v === "monthly" ? "Monthly" : "Yearly"}
            </button>
          ))}
        </div>
        {currencies.length > 1 ? (
          <label className="inline-flex items-center gap-2 text-sm text-muted">
            <span className="sr-only">Currency</span>
            <select
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="min-h-10 rounded-full border border-border bg-surface px-4 font-medium text-foreground"
              aria-label="Show prices in"
            >
              {currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <p className="mt-3 text-center text-sm text-muted">
        {interval === "annual" ? "Pay a year upfront and save — the lower rate below is per month. " : ""}
        {currency && !currency.is_base ? `Shown in ${currency.code} for reference; you're charged in ${base?.code ?? "UGX"}.` : ""}
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <Plan name="Free" priceLabel={currency ? money(0, currency) : "UGX 0"} per="forever" note="Everything to show your business." lines={FREE_FEATURES} cta={{ label: "Open your business", href: START }} />
        <Plan
          name="Basic"
          perMonth={prices.basic[interval]}
          interval={interval}
          currency={currency}
          note="Everything in Free, and:"
          lines={TIER_FEATURES.basic}
          cta={{ label: "Get Basic", href: planHref }}
        />
        <Plan
          name="Pro"
          highlight
          perMonth={prices.pro[interval]}
          interval={interval}
          currency={currency}
          note="Everything in Basic, and:"
          lines={TIER_FEATURES.pro}
          cta={{ label: "Get Pro", href: planHref }}
          footnote="Every business can try Pro free for 14 days. Pay from your Aming card, MTN or Airtel; renews by itself if you want, stop any time."
        />
      </div>
    </>
  );
}

function Plan({
  name,
  priceLabel,
  per,
  perMonth,
  interval,
  currency,
  note,
  lines,
  cta,
  footnote,
  highlight,
}: {
  name: string;
  /** A fixed label (Free's "UGX 0"); otherwise built from perMonth + currency. */
  priceLabel?: string;
  per?: string;
  perMonth?: number | null;
  interval?: PlanInterval;
  currency?: Currency;
  note: string;
  lines: readonly string[];
  cta: { label: string; href: string };
  footnote?: string;
  highlight?: boolean;
}) {
  const hasPrice = priceLabel !== undefined || !!perMonth;
  const big = priceLabel ?? (perMonth && currency ? money(perMonth, currency) : "Coming soon");
  const unit = priceLabel ? per : perMonth ? "per month" : null;
  const yearly = perMonth && interval === "annual" && currency ? `Billed yearly — ${money(planTotal(perMonth, "annual"), currency)}` : null;

  return (
    <section className={`flex flex-col rounded-3xl border p-6 sm:p-8 ${highlight ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20 dark:bg-brand-500/10" : "border-border bg-surface"}`}>
      <div className="flex items-center gap-2">
        <h2 className="text-lg font-semibold">{name}</h2>
        {highlight ? <span className="rounded-full bg-brand-500 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-white">Most complete</span> : null}
      </div>
      <div className="mt-3 min-h-[3.75rem]">
        <p className="text-3xl font-bold leading-none tnum sm:text-4xl">{big}</p>
        {unit ? <p className="mt-1.5 text-sm text-muted">{unit}</p> : null}
        {yearly ? <p className="mt-1 text-xs text-muted">{yearly}</p> : null}
      </div>
      <p className="mt-5 text-sm font-medium">{note}</p>
      <ul className="mt-3 flex-1 space-y-3 text-sm">
        {lines.map((l) => (
          <li key={l} className="flex gap-3">
            <span aria-hidden className="mt-0.5 text-brand-500">
              ✓
            </span>
            <span>{l}</span>
          </li>
        ))}
      </ul>
      <Link
        href={cta.href}
        className={`mt-6 inline-flex min-h-12 items-center justify-center rounded-[var(--radius)] px-5 font-semibold transition-colors ${highlight ? "bg-brand-500 text-white hover:bg-brand-600" : "border border-border hover:border-foreground"} ${hasPrice ? "" : "pointer-events-none opacity-60"}`}
      >
        {cta.label}
      </Link>
      {footnote ? <p className="mt-4 text-xs text-muted">{footnote}</p> : null}
    </section>
  );
}
