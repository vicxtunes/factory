"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { BottomSheet } from "@repo/ui/BottomSheet";
import { Button } from "@repo/ui/Button";
import { changeProAutoRenew, payForPlan, startProTrial } from "@repo/lib/pro/actions";
import { BUSINESS_DAILY, VISITOR_DAILY } from "@repo/lib/business-chat/core";
import type { ChatUsage } from "@repo/lib/business-chat/server";
import { atLeast, canStartTrial, onTrial, planTotal, TIER_FEATURES, TRIAL_DAYS, type PlanInterval, type PlanPrices, type ProStatus, type Tier } from "@repo/lib/pro/core";

import { DomainBox } from "./DomainBox";
import { day, PayMonthSheet, ugx } from "./PayMonthSheet";

const LABEL: Record<Tier, string> = { free: "Free", basic: "Basic", pro: "Pro" };
const PAID: Exclude<Tier, "free">[] = ["basic", "pro"];

/**
 * The owner's plan chooser: where the business stands (Free, Basic, Pro,
 * trial or ended), the two paid plans billed monthly or yearly, paying for
 * one from the Aming card, whether it renews by itself, and (on Pro) the
 * own domain and the page chat's allowance.
 */
export function ProPanel({ status, tier, prices, balance, chat }: { status: ProStatus; tier: Tier; prices: PlanPrices; balance: number; chat: ChatUsage | null }) {
  const router = useRouter();
  const [interval, setInterval] = useState<PlanInterval>(status.interval ?? "monthly");
  const [buying, setBuying] = useState<Exclude<Tier, "free"> | null>(null);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const trial = onTrial(status);
  const mayTryPro = tier === "free" && canStartTrial(status);
  const active = !!status.until && new Date(status.until) > new Date();

  const headline = trial
    ? `Free Pro trial until ${day(status.until!)}`
    : active
      ? `${LABEL[tier]} until ${day(status.until!)}`
      : tier !== "free"
        ? `${LABEL[tier]} access`
        : status.until
          ? `Your plan ended ${day(status.until)}`
          : "You're on the Free plan";
  const sub = trial
    ? "Everything in Pro is yours to try. When the trial ends, your business goes back to Free unless you pick a plan."
    : active
      ? status.autoRenew
        ? `It renews by itself on ${day(status.until!)} from your Aming card.`
        : "It doesn't renew by itself: pay again before it ends to keep it."
      : "Free gives your public page, packages and products. Pick a plan to open your management workspace and more.";

  return (
    <section className="rounded-2xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">Your plan</p>
          <h2 className="mt-1 text-lg font-semibold">{headline}</h2>
          <p className="mt-1 max-w-prose text-sm text-muted">{sub}</p>
        </div>
        <IntervalToggle value={interval} onChange={setInterval} />
      </div>

      {mayTryPro ? (
        <div className="mt-5 rounded-2xl border border-brand-300 bg-brand-50 p-4 dark:border-brand-500/30 dark:bg-brand-500/10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 text-sm">
              <span className="font-semibold">Try Pro free for {TRIAL_DAYS} days.</span> Everything in Pro, no card needed — the {TRIAL_DAYS} days start when you tap, not before.
            </p>
            <Button
              type="button"
              variant="primary"
              disabled={pending}
              onClick={() => {
                setTrialError(null);
                start(async () => {
                  const r = await startProTrial();
                  if (!r.ok) return setTrialError(r.error);
                  router.refresh();
                });
              }}
            >
              Try Pro free
            </Button>
          </div>
          {trialError ? <p className="mt-2 text-sm text-error-600">{trialError}</p> : null}
        </div>
      ) : null}

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {PAID.map((t) => {
          const perMonth = prices[t][interval];
          const onThis = active && tier === t;
          return (
            <div key={t} className={`flex flex-col rounded-2xl border p-4 ${t === "pro" ? "border-brand-300 bg-brand-50 dark:border-brand-500/30 dark:bg-brand-500/10" : "border-border"}`}>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold">{LABEL[t]}</h3>
                {onThis ? <span className="rounded-full bg-brand-500 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-white">Your plan</span> : null}
              </div>
              <p className="mt-2">
                {perMonth ? (
                  <>
                    <span className="text-2xl font-semibold tnum">{ugx(perMonth)}</span>
                    <span className="ml-1 text-sm text-muted">a month</span>
                    {interval === "annual" ? <span className="block text-xs text-muted">Billed yearly — {ugx(planTotal(perMonth, "annual"))}</span> : null}
                  </>
                ) : (
                  <span className="text-sm text-muted">Not on sale yet</span>
                )}
              </p>
              <ul className="mt-3 flex-1 space-y-1.5 text-sm">
                {TIER_FEATURES[t].map((f) => (
                  <li key={f} className="flex gap-2">
                    <span aria-hidden className="text-brand-500">✓</span>
                    {f}
                  </li>
                ))}
              </ul>
              {perMonth ? (
                <Button type="button" variant={t === "pro" ? "primary" : "secondary"} className="mt-4" onClick={() => setBuying(t)}>
                  {onThis ? `Renew ${LABEL[t]}` : `Get ${LABEL[t]}`}
                </Button>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {active && !trial ? (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={status.autoRenew}
              disabled={pending}
              onChange={(e) =>
                start(async () => {
                  await changeProAutoRenew(e.target.checked);
                  router.refresh();
                })
              }
            />
            Renew my plan by itself
          </label>
        ) : null}
        <a href="/pricing" target="_blank" rel="noreferrer" className="text-sm font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-400">
          Compare the plans
        </a>
      </div>

      {atLeast(tier, "basic") && chat ? <ChatAllowance chat={chat} /> : null}
      <DomainBox domain={status.domain} pro={tier === "pro"} />

      {PAID.map((t) => {
        const perMonth = prices[t][interval];
        if (!perMonth) return null;
        const amount = planTotal(perMonth, interval);
        return (
          <BottomSheet key={t} open={buying === t} onClose={() => setBuying(null)} title={`Get ${LABEL[t]}`}>
            {buying === t ? (
              <PayMonthSheet
                what={`${LABEL[t]}, ${interval === "annual" ? "one year" : "one month"}`}
                price={amount}
                period={interval === "annual" ? "year" : "month"}
                balance={balance}
                from={active ? status.until : null}
                pay={(renew) => payForPlan({ tier: t, interval, amount, autoRenew: renew })}
                doneText={(until) => `You have ${LABEL[t]} until ${day(until)}.`}
                onClose={() => setBuying(null)}
              />
            ) : null}
          </BottomSheet>
        );
      })}
    </section>
  );
}

function IntervalToggle({ value, onChange }: { value: PlanInterval; onChange: (v: PlanInterval) => void }) {
  return (
    <div className="inline-flex rounded-full border border-border bg-background p-0.5 text-sm">
      {(["monthly", "annual"] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={`min-h-9 rounded-full px-3 font-medium ${value === v ? "bg-brand-500 text-white" : "text-muted hover:text-foreground"}`}
        >
          {v === "monthly" ? "Monthly" : "Yearly"}
        </button>
      ))}
    </div>
  );
}

/**
 * Ask us, the chat on the business's page (packages/lib/business-chat): how
 * much of it is used and its limits, so a pause never surprises the owner.
 */
function ChatAllowance({ chat }: { chat: ChatUsage }) {
  const resets = new Date(chat.resetsAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  const full = chat.usedPercent >= 100;
  return (
    <div className="mt-5 rounded-xl border border-border bg-surface p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">Ask us, the chat on your page</p>
        <p className="text-muted tnum">
          {chat.answersThisMonth} answers this month · {chat.answersToday} today
        </p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-background" role="progressbar" aria-label="This month's chat allowance used" aria-valuenow={chat.usedPercent} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${full ? "bg-error-500" : chat.usedPercent >= 80 ? "bg-warning-500" : "bg-brand-500"}`} style={{ width: `${chat.usedPercent}%` }} />
      </div>
      <p className="mt-2 text-muted">
        {full ? `This month's allowance is used: the chat rests until ${resets} and visitors see your phone and WhatsApp.` : `${chat.usedPercent}% of this month's allowance used. It starts again on ${resets}.`}
      </p>
      <p className="mt-1 text-xs text-muted">
        Limits: up to {BUSINESS_DAILY} answers a day, and a monthly allowance. Each visitor can ask up to {VISITOR_DAILY} questions a day. When a limit is reached the chat pauses, visitors are given your phone and WhatsApp, and we tell you.
      </p>
    </div>
  );
}
