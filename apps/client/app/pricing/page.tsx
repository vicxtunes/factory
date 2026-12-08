import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { getClientSession } from "@repo/lib/auth/session";
import { PAGE_TEMPLATES } from "@repo/lib/pro/core";
import { PricingPlans } from "@repo/ui/pro/PricingPlans";
import { planPrices, proPage } from "@repo/lib/pro/server";
import { fetchCurrencies } from "@repo/lib/queries";
import { SUPPORT_PHONE_INTL } from "@repo/lib/support/constants";

export const metadata: Metadata = { title: "Pricing", description: "Aming's Free plan shows your business online. Basic adds your management workspace; Pro adds social media, ads, teams and more." };

const WRAP = "mx-auto w-full max-w-5xl px-4 sm:px-6";
const START = "/?signin=new";

/**
 * Free, Basic and Pro for anyone. The headline and blurb are the boss's
 * (staff dashboard → Studios → Pro); the prices come from plan_pricing. Read
 * on each visit so a change shows at once.
 */
export default async function PricingPage() {
  await connection();
  const [page, prices, currencies, session] = await Promise.all([proPage(), planPrices(), fetchCurrencies(true), getClientSession()]);
  // A paid plan is picked inside the business; a signed-out visitor signs up first
  // (otherwise /studio/pro bounces them back to the landing page).
  const planHref = session ? "/studio/pro" : START;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className={`${WRAP} flex h-16 items-center justify-between gap-4`}>
          <Link href="/" className="text-xl font-bold tracking-tight">
            Aming <span className="text-brand-500">Space</span>
          </Link>
          <div className="flex items-center gap-2 text-sm">
            <Link href="/?signin=1" className="rounded-md px-3 py-2 font-medium hover:bg-surface">
              Log in
            </Link>
            <Link href={START} className="rounded-md border border-border px-3 py-2 font-medium hover:border-foreground">
              Sign up
            </Link>
          </div>
        </div>
      </header>

      <main className={`${WRAP} py-12 sm:py-16`}>
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">Pricing</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-balance sm:text-5xl">{page.headline}</h1>
          {page.blurb ? <p className="mt-4 text-lg text-muted text-pretty">{page.blurb}</p> : null}
        </div>

        <PricingPlans prices={prices} currencies={currencies} planHref={planHref} />

        <section className="mt-16">
          <h2 className="text-center text-2xl font-semibold tracking-tight">The page looks</h2>
          <p className="mt-2 text-center text-sm text-muted">A real business&apos;s page in each look.</p>
          <ul className="mt-6 grid gap-6 md:grid-cols-2">
            {PAGE_TEMPLATES.map((t) => (
              <li key={t.id} className="overflow-hidden rounded-2xl border border-border bg-surface">
                {/* eslint-disable-next-line @next/next/no-img-element -- a fixed picture from public/, shown as is */}
                <img src={t.screenshot} alt={`A business page in the ${t.name} look`} width={1200} height={675} loading="lazy" className="aspect-video w-full border-b border-border object-cover object-top" />
                <div className="space-y-1 p-4">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold">{t.name}</h3>
                    {t.pro ? <span className="rounded-full bg-brand-500 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-white">Pro</span> : <span className="text-xs text-muted">Free</span>}
                  </div>
                  <p className="text-sm text-muted">{t.summary}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-16 text-center text-sm text-muted">
          Questions?{" "}
          <a href={`https://wa.me/${SUPPORT_PHONE_INTL}`} className="font-medium text-foreground underline underline-offset-4">
            WhatsApp us
          </a>
        </p>
      </main>
    </div>
  );
}
