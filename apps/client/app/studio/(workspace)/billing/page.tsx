import Link from "next/link";
import { notFound } from "next/navigation";

import { SectionLabel } from "@repo/ui/SectionLabel";
import { UsageBar } from "@repo/ui/photos/UsageBar";
import { RowsSkeleton } from "@repo/ui/skeletons/blocks";
import { Loading } from "@repo/ui/skeletons/Loading";
import { chatUsage } from "@repo/lib/business-chat/server";
import { creditSummary } from "@repo/lib/business-messages/credits";
import { photos } from "@repo/lib/photos/server";
import { atLeast, TIER_SPACE_GB, type Tier } from "@repo/lib/pro/core";
import { planPayments, planPrices, proStatus, tierOf } from "@repo/lib/pro/server";
import { requireStudio, type CallerStudio } from "@repo/lib/studios/server";

export const metadata = { title: "Usage & billing · My Business" };

const TIER_LABEL: Record<Tier, string> = { free: "Free", basic: "Basic", pro: "Pro" };
const ugx = (n: number) => `UGX ${Math.round(n).toLocaleString("en-UG")}`;

// What the business is paying for and how much of it they're using: their plan,
// storage, the AI that's metered (credits + chat answers), and past charges.
// Owner-only — it shows the card balance and the plan. Open on every tier so a
// Free business sees its usage and the upgrade.
export default async function BillingPage() {
  const caller = await requireStudio("anyone");
  if (!caller.access.owner) notFound();
  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold">Usage & billing</h2>
        <p className="text-sm text-muted">Your plan, your space, and the tools charged by use.</p>
      </div>
      <Loading skeleton={<RowsSkeleton rows={5} />}>
        <Body caller={caller} />
      </Loading>
    </div>
  );
}

async function Body({ caller }: { caller: CallerStudio }) {
  const { studio, scope } = caller;
  const [status, tier, prices, usage, payments] = await Promise.all([proStatus(studio.id), tierOf(studio.id), planPrices(), photos.usage(scope), planPayments(studio.id)]);
  // Credits and the chat allowance only exist from Basic up (packages/lib/business-messages/credits.ts).
  const [credits, chat] = atLeast(tier, "basic") ? await Promise.all([creditSummary(studio.id), chatUsage(studio.id).catch(() => null)]) : [null, null];

  const now = new Date();
  const until = status.until ? new Date(status.until) : null;
  const active = tier !== "free" && !!until && until > now;
  const onTrial = active && !!status.trialUntil && status.trialUntil === status.until;
  const perMonth = tier !== "free" && status.interval ? prices[tier][status.interval] : null;
  const date = (iso: string) => new Date(iso).toLocaleDateString(scope.locale, { day: "numeric", month: "short", year: "numeric", timeZone: scope.timeZone });

  return (
    <>
      <section>
        <SectionLabel>Your plan</SectionLabel>
        <div className="mt-2 rounded-2xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-lg font-semibold">
                {TIER_LABEL[tier]} plan
                {active && status.interval ? <span className="ml-2 text-sm font-normal text-muted">billed {status.interval === "annual" ? "yearly" : "monthly"}</span> : null}
              </p>
              <p className="mt-1 text-sm text-muted">
                {tier === "free"
                  ? "Your public page and catalog. Upgrade to open your management workspace and more."
                  : !active
                    ? "Early access — Pro features are on."
                    : onTrial
                      ? `Free trial — ends ${date(status.until!)}.`
                      : `${status.autoRenew ? "Renews" : "Ends"} ${date(status.until!)}.${perMonth ? ` ${ugx(perMonth)}/month.` : ""}`}
              </p>
            </div>
            <Link href="/studio/pro" className="inline-flex min-h-10 items-center rounded-[var(--radius)] border border-border px-4 text-sm font-semibold hover:border-foreground">
              {tier === "free" ? "See plans" : "Manage plan"}
            </Link>
          </div>
        </div>
      </section>

      <section>
        <SectionLabel>Storage</SectionLabel>
        <div className="mt-2 rounded-2xl border border-border bg-surface p-5">
          <UsageBar usage={usage} />
          <p className="mt-2 text-xs text-muted">{TIER_SPACE_GB[tier]} GB with your {TIER_LABEL[tier]} plan.</p>
        </div>
      </section>

      <section>
        <SectionLabel>AI, charged by use</SectionLabel>
        <div className="mt-2 rounded-2xl border border-border bg-surface p-5">
          {credits ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat label="Credits left" value={ugx(credits.balance)} />
              <Stat label="Used this month" value={ugx(credits.usedThisMonth)} />
              <Stat label="Chat answers this month" value={`${chat?.answersThisMonth ?? 0}${chat ? ` · ${chat.answersToday} today` : ""}`} />
            </div>
          ) : (
            <p className="text-sm text-muted">
              Your AI assistant answers clients using monthly credits — part of Basic and Pro.{" "}
              <Link href="/studio/pro" className="font-medium text-brand-600 hover:underline">
                Pick a plan
              </Link>{" "}
              to switch it on.
            </p>
          )}
          {credits ? <p className="mt-3 text-xs text-muted">Your plan tops up credits each month{chat ? `; the chat allowance resets ${date(chat.resetsAt)}` : ""}. Buy more any time on your Leads page.</p> : null}
        </div>
      </section>

      <section>
        <SectionLabel>Payments</SectionLabel>
        <div className="mt-2 overflow-hidden rounded-2xl border border-border bg-surface">
          {payments.length === 0 ? (
            <p className="p-5 text-sm text-muted">No plan payments yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted">
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Plan</th>
                  <th className="px-5 py-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p, i) => (
                  <tr key={`${p.at}-${i}`} className="border-b border-border last:border-0">
                    <td className="px-5 py-3 tnum">{date(p.at)}</td>
                    <td className="px-5 py-3">
                      {TIER_LABEL[p.plan]}
                      {p.interval ? <span className="text-muted"> · {p.interval === "annual" ? "yearly" : "monthly"}</span> : null}
                      {p.auto ? <span className="text-muted"> · auto</span> : null}
                    </td>
                    <td className="px-5 py-3 text-right tnum">{ugx(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tnum">{value}</p>
    </div>
  );
}
