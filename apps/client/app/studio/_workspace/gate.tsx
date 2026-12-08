import type { ReactNode } from "react";

import { HomeHero } from "@repo/ui/home/HomeBits";
import { atLeast, type Tier } from "@repo/lib/pro/core";
import { tierOf } from "@repo/lib/pro/server";

/**
 * A workspace page's plan gate: null when the business's tier is `min` or
 * higher (the page may render), else an upgrade prompt to return in its place
 * (direct links are guarded even though the nav hides the page). Basic opens
 * Studio Management and business documents; Pro opens social, ads, teams and
 * the agentic business manager.
 */
export async function tierGate(studioId: string, min: Exclude<Tier, "free">): Promise<ReactNode | null> {
  if (atLeast(await tierOf(studioId), min)) return null;
  const copy =
    min === "pro"
      ? { title: "This is a Pro feature", text: "Social media, ads, teams and your agentic business manager come with Pro. Upgrade to switch it on." }
      : { title: "Upgrade to manage your business", text: "Clients, bookings, projects, tasks, money and your invoices and quotations come with Basic. Pick a plan to open your Studio Management." };
  return <HomeHero title={copy.title} text={copy.text} cta={{ label: "See plans", href: "/studio/pro" }} />;
}
