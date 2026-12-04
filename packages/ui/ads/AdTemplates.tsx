"use client";

import Link from "next/link";

import { Plus, Template } from "@repo/ui/social/editor/icons";

import { FLYER_TEMPLATES } from "./flyerTemplates";

/**
 * Social Media → Ads templates (owner, 2026-12-01: "a page called Ads Templates, we can put all the
 * future templates"): every flyer template (./flyerTemplates) as a card with a live preview made from
 * the business's own work. A card opens that template's own customiser page (./AdTemplateCustomizer).
 * A flyer used as an ad is handed to the Ads page (FLYER_KEY), which opens New ad.
 */
export const FLYER_KEY = "aming:ad-flyer";

export function AdTemplates() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Ads templates</h1>
        <p className="text-sm text-muted">Made from your packages, services and photos</p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {FLYER_TEMPLATES.map((t) => (
          <li key={t.id} className="overflow-hidden rounded-2xl border border-border bg-surface shadow-theme-xs">
            <Link href={`/studio/social/templates/${t.id}`} className="block" aria-label={`Open ${t.name}`}>
              <t.Preview />
              <div className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-semibold">{t.name}</p>
                  <p className="text-xs text-muted">{t.blurb}</p>
                </div>
                <span className="shrink-0 rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-medium text-white">Use</span>
              </div>
            </Link>
          </li>
        ))}
        <li className="flex min-h-60 flex-col items-center justify-center rounded-2xl border border-dashed border-border p-6 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/15">
            <Template className="size-6" />
          </span>
          <p className="mt-3 text-sm font-semibold">More coming</p>
          <p className="mt-1 flex items-center gap-1 text-xs text-muted">
            <Plus className="size-3" /> New templates show here
          </p>
        </li>
      </ul>
    </div>
  );
}
