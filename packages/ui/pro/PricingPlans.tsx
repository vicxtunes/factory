"use client";

import Link from "next/link";
import { useState } from "react";

import { FREE_FEATURES, planTotal, TIER_FEATURES, type PlanInterval, type PlanPrices } from "@repo/lib/pro/core";

const ugx = (n: number) => `UGX ${n.toLocaleString("en-UG")}`;
const START = "/?signin=new";

/** Free, Basic and Pro side by side with a monthly/yearly toggle (the public pricing page). */
export function PricingPlans({ prices }: { prices: PlanPrices }) {
  const [interval, setInterval] = useState<PlanInterval>("monthly");
  return (
    <>
      <div className="mt-10 flex justify-center">
        <div className="inline-flex rounded-full border border-border bg-surface p-1 text-sm">
          {(["monthly", "annual"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={interval === v}
              onClick={() => setInterval(v)}
              className={`min-h-10 rounded-full px-4 font-medium ${interval === v ? "bg-brand-500 text-white" : "text-muted hover:text-foreground"}`}
            >
              {v === "monthly" ? "Monthly" : "Yearly"}
            </button>
          ))}
        </div>
      </div>
      {interval === "annual" ? <p className="mt-3 text-center text-sm text-muted">Pay a year upfront and save — the lower rate below is per month.</p> : null}

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <Plan name="Free" price="UGX 0" per="forever" note="Everything to show your business." lines={FREE_FEATURES} cta={{ label: "Open your business", href: START }} />
        <Plan
          name="Basic"
          perMonth={prices.basic[interval]}
          interval={interval}
          note="Everything in Free, and:"
          lines={TIER_FEATURES.basic}
          cta={{ label: "Get Basic", href: "/studio/pro" }}
        />
        <Plan
          name="Pro"
          highlight
          perMonth={prices.pro[interval]}
          interval={interval}
          note="Everything in Basic, and:"
          lines={TIER_FEATURES.pro}
          cta={{ label: "Get Pro", href: "/studio/pro" }}
          footnote="Every new business gets 14 days of Pro free. Pay from your Aming card, MTN or Airtel; renews by itself if you want, stop any time."
        />
      </div>
    </>
  );
}

function Plan({
  name,
  price,
  per,
  perMonth,
  interval,
  note,
  lines,
  cta,
  footnote,
  highlight,
}: {
  name: string;
  /** A fixed price label (Free); otherwise use perMonth + interval. */
  price?: string;
  per?: string;
  perMonth?: number | null;
  interval?: PlanInterval;
  note: string;
  lines: readonly string[];
  cta: { label: string; href: string };
  footnote?: string;
  highlight?: boolean;
}) {
  const shownPrice = price ?? (perMonth ? ugx(perMonth) : "Coming soon");
  const shownPer = price ? per : perMonth ? "a month" : null;
  return (
    <section className={`flex flex-col rounded-3xl border p-6 sm:p-8 ${highlight ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20 dark:bg-brand-500/10" : "border-border bg-surface"}`}>
      <h2 className="text-lg font-semibold">{name}</h2>
      <p className="mt-3">
        <span className="text-3xl font-bold tnum sm:text-4xl">{shownPrice}</span>
        {shownPer ? <span className="ml-1 text-sm text-muted">{shownPer}</span> : null}
      </p>
      {perMonth && interval === "annual" ? <p className="mt-1 text-xs text-muted">Billed yearly — {ugx(planTotal(perMonth, "annual"))}</p> : <p className="mt-1 text-xs text-transparent" aria-hidden>·</p>}
      <p className="mt-4 text-sm font-medium">{note}</p>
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
        className={`mt-6 inline-flex min-h-12 items-center justify-center rounded-[var(--radius)] px-5 font-semibold ${highlight ? "bg-brand-500 text-white hover:bg-brand-600" : "border border-border hover:border-foreground"}`}
      >
        {cta.label}
      </Link>
      {footnote ? <p className="mt-4 text-xs text-muted">{footnote}</p> : null}
    </section>
  );
}
