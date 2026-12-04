"use client";

// Factory → Flyer templates → one template's customiser page, scoped to a
// managed business (/dashboard/flyer-templates/[tenant]/[template]). Builds the
// flyer from and saves it to that business, then returns to the gallery.

import { useMemo } from "react";
import { useRouter } from "next/navigation";

import { businessFlyerAlbum, businessFlyerPhotos, businessPriceList, confirmFlyerUpload, startFlyerUpload } from "@repo/lib/managed/actions";
import { FLYER_TEMPLATES } from "@repo/ui/ads/flyerTemplates";
import type { FlyerSource } from "@repo/ui/ads/PriceListDesigner";
import { BackLink } from "@repo/ui/navigation/back";
import { toast } from "@repo/ui/Toaster";

export function FlyerCustomizer({ tenantId, templateId }: { tenantId: string; templateId: string }) {
  const router = useRouter();
  const back = `/dashboard/flyer-templates?tenant=${tenantId}`;
  const template = FLYER_TEMPLATES.find((t) => t.id === templateId);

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
    toast.success("Flyer saved", { description: "It's in the business's Ad flyers album — start the ad from the business's page." });
    router.push(`/dashboard/managed/${tenantId}`);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <BackLink href={back} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground">
          <span aria-hidden>←</span> Templates
        </BackLink>
        {template ? <h1 className="text-xl font-semibold text-foreground">{template.name}</h1> : null}
      </div>
      {template ? (
        <template.Designer source={source} onUseAsAd={saveAsAd} />
      ) : (
        <p className="text-sm text-muted">That template doesn&rsquo;t exist.</p>
      )}
    </div>
  );
}
