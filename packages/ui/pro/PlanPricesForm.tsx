"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@repo/ui/Button";
import { Field, TextInput } from "@repo/ui/Field";
import { FormSheet } from "@repo/ui/FormSheet";
import { setTierPrice } from "@repo/lib/pro/actions";
import { planTotal, type PlanInterval, type PlanPrices } from "@repo/lib/pro/core";

const ugx = (n: number) => `UGX ${n.toLocaleString("en-UG")}`;
const LABEL = { basic: "Basic", pro: "Pro" } as const;
type PaidTier = keyof typeof LABEL;

/**
 * The boss's plan prices: Basic and Pro, each monthly or yearly (per-month;
 * a year is 12 × it). Shown here, changed in a pop-up; no price takes that
 * plan+interval off sale. Also the tier counts.
 */
export function PlanPricesForm({ prices, counts }: { prices: PlanPrices; counts: Record<PaidTier, number> }) {
  const router = useRouter();
  const [edit, setEdit] = useState<{ tier: PaidTier; interval: PlanInterval } | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function open(tier: PaidTier, interval: PlanInterval) {
    setError(null);
    setValue(prices[tier][interval] ? String(prices[tier][interval]) : "");
    setEdit({ tier, interval });
  }
  function save(price: number | null) {
    if (!edit) return;
    setError(null);
    start(async () => {
      const res = await setTierPrice({ tier: edit.tier, interval: edit.interval, price });
      if (!res.ok) return setError(res.error);
      router.refresh();
      setEdit(null);
    });
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Tile label="Businesses on Basic" value={String(counts.basic)} />
        <Tile label="Businesses on Pro" value={String(counts.pro)} />
      </div>
      <div className="space-y-2">
        {(["basic", "pro"] as const).map((tier) => (
          <div key={tier} className="rounded-xl border border-border bg-surface p-3">
            <p className="mb-2 text-sm font-semibold">{LABEL[tier]}</p>
            <div className="grid grid-cols-2 gap-2">
              {(["monthly", "annual"] as const).map((interval) => (
                <button
                  key={interval}
                  type="button"
                  onClick={() => open(tier, interval)}
                  className="rounded-lg border border-border p-2 text-left hover:border-foreground"
                >
                  <span className="block text-xs text-muted">{interval === "monthly" ? "Monthly (per month)" : "Yearly (per month)"}</span>
                  <span className="block font-semibold tnum">{prices[tier][interval] ? ugx(prices[tier][interval]!) : "Not on sale"}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted">Yearly is billed a year upfront at the per-month rate × 12. Every new business gets 14 days of Pro free.</p>

      <FormSheet open={!!edit} onClose={() => setEdit(null)} title={edit ? `${LABEL[edit.tier]} — ${edit.interval === "annual" ? "yearly" : "monthly"}` : ""}>
        {edit ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              save(Number(value));
            }}
          >
            <p className="text-sm text-muted">
              The per-month price a business pays for {LABEL[edit.tier]}
              {edit.interval === "annual" ? ", billed a year upfront" : ""}.{value ? ` ${edit.interval === "annual" ? `A year is ${ugx(planTotal(Number(value), "annual"))}.` : ""}` : ""}
            </p>
            <Field label="Price a month (UGX)">
              <TextInput inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))} placeholder="40000" required />
            </Field>
            {error ? <p className="text-sm text-error-600 dark:text-error-400">{error}</p> : null}
            <Button type="submit" className="w-full" loading={pending}>
              Save price
            </Button>
            {prices[edit.tier][edit.interval] ? (
              <Button type="button" variant="ghost" className="w-full" disabled={pending} onClick={() => save(null)}>
                Take off sale
              </Button>
            ) : null}
          </form>
        ) : null}
      </FormSheet>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3">
      <span className="block text-xs text-muted">{label}</span>
      <span className="block font-semibold tnum">{value}</span>
    </div>
  );
}
