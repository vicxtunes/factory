"use client";

// Factory → Flyer templates: one place for the Aming team to make a flyer for
// any managed business (packages/lib/managed). Pick the business, open a
// template on its own customiser page, design it, then download it or save it
// as an ad's photo. Every flyer is built from and saved to that business,
// through the shared flyer templates the business itself uses
// (packages/ui/ads/flyerTemplates).

import { useMemo, useState } from "react";
import Link from "next/link";

import { businessFlyerAlbum, businessFlyerPhotos, businessPriceList, confirmFlyerUpload, startFlyerUpload } from "@repo/lib/managed/actions";
import { FLYER_TEMPLATES } from "@repo/ui/ads/flyerTemplates";
import type { FlyerSource } from "@repo/ui/ads/PriceListDesigner";
import { Field, Select } from "@repo/ui/Field";

export function FlyerWorkspace({ businesses, initialTenant = "" }: { businesses: { tenantId: string; name: string }[]; initialTenant?: string }) {
  const [tenantId, setTenantId] = useState(initialTenant);

  // The selected business's data, for each template's live preview card.
  const source = useMemo<FlyerSource>(
    () => ({
      priceList: () => businessPriceList(tenantId),
      photoChoices: () => businessFlyerPhotos(tenantId),
      flyerAlbum: () => businessFlyerAlbum(tenantId),
      startUpload: (input) => startFlyerUpload(tenantId, input),
      confirmUpload: (input) => confirmFlyerUpload(tenantId, input),
    }),
    [tenantId],
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Flyer templates</h1>
        <p className="text-sm text-muted">Make a flyer for a managed business, then download it or use it as an ad.</p>
      </div>

      {businesses.length === 0 ? (
        <p className="rounded-[var(--radius)] border border-border bg-white p-4 text-sm text-muted dark:bg-gray-900">No managed businesses yet. A business shows here once it hands its ads &amp; leads to Aming.</p>
      ) : (
        <>
          <div className="max-w-sm">
            <Field label="Business">
              <Select value={tenantId} onChange={(e) => setTenantId(e.target.value)}>
                <option value="">Choose a business…</option>
                {businesses.map((b) => (
                  <option key={b.tenantId} value={b.tenantId}>{b.name}</option>
                ))}
              </Select>
            </Field>
          </div>

          {tenantId ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {FLYER_TEMPLATES.map((t) => (
                <li key={t.id} className="overflow-hidden rounded-2xl border border-border bg-surface shadow-theme-xs">
                  <Link href={`/dashboard/flyer-templates/${tenantId}/${t.id}`} className="block" aria-label={`Open ${t.name}`}>
                    <t.Preview source={source} />
                    <div className="flex items-center justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <p className="font-semibold">{t.name}</p>
                        <p className="text-xs text-muted">{t.blurb}</p>
                      </div>
                      <span className="shrink-0 rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-medium text-white">Open</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Pick a business to see its flyer templates.</p>
          )}
        </>
      )}
    </div>
  );
}
