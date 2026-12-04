"use client";

// Factory → Flyer templates: one place for the Aming team to make a flyer for
// any managed business (packages/lib/managed). Pick the business, open a
// template, design it, then download it or save it as an ad's photo. The flyer
// is built from and saved to that business, through the same designer the
// business itself uses (packages/ui/ads/PriceListDesigner).

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { businessFlyerAlbum, businessFlyerPhotos, businessPriceList, confirmFlyerUpload, startFlyerUpload } from "@repo/lib/managed/actions";
import { PriceListDesigner, PriceListPreview, type FlyerSource } from "@repo/ui/ads/PriceListDesigner";
import { Button } from "@repo/ui/Button";
import { Field, Select } from "@repo/ui/Field";
import { toast } from "@repo/ui/Toaster";

export function FlyerWorkspace({ businesses }: { businesses: { tenantId: string; name: string }[] }) {
  const router = useRouter();
  const [tenantId, setTenantId] = useState("");
  const [open, setOpen] = useState(false);

  // The flyer's data and uploads, scoped to the chosen business.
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

  function saveAsAd() {
    setOpen(false);
    toast.success("Flyer saved", { description: "It's in the business's Ad flyers album — start the ad from the business's page." });
    router.push(`/dashboard/managed/${tenantId}`);
  }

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
              <li className="overflow-hidden rounded-2xl border border-border bg-surface shadow-theme-xs">
                <button type="button" onClick={() => setOpen(true)} className="block w-full" aria-label="Open Price list flyer">
                  <PriceListPreview source={source} />
                </button>
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="font-semibold">Price list flyer</p>
                    <p className="text-xs text-muted">Packages and prices · 8K, 4K, ad</p>
                  </div>
                  <Button size="sm" onClick={() => setOpen(true)}>Open</Button>
                </div>
              </li>
            </ul>
          ) : (
            <p className="text-sm text-muted">Pick a business to see its flyer templates.</p>
          )}
        </>
      )}

      {open && tenantId ? <PriceListDesigner source={source} onClose={() => setOpen(false)} onUseAsAd={() => saveAsAd()} /> : null}
    </div>
  );
}
