"use client";

// One flyer template's own customiser page (/studio/social/templates/[template]).
// Picks the template from ./flyerTemplates and renders its full-page designer; a
// flyer "used as an ad" is handed to the Ads page the same way the gallery does it.

import { useRouter } from "next/navigation";

import { BackLink } from "@repo/ui/navigation/back";

import { FLYER_KEY } from "./AdTemplates";
import { FLYER_TEMPLATES } from "./flyerTemplates";
import type { FlyerForAd } from "./PriceListDesigner";

const BACK = "/studio/social/templates";

export function AdTemplateCustomizer({ templateId, canUseAsAd }: { templateId: string; canUseAsAd: boolean }) {
  const router = useRouter();
  const template = FLYER_TEMPLATES.find((t) => t.id === templateId);

  function useAsAd(flyer: FlyerForAd) {
    try {
      sessionStorage.setItem(FLYER_KEY, JSON.stringify(flyer));
    } catch {
      // No storage: New ad opens and the flyer is in its "Ad flyers" album to pick.
    }
    router.push("/studio/social/ads?new=flyer");
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <BackLink href={BACK} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground">
          <span aria-hidden>←</span> Templates
        </BackLink>
        {template ? <h1 className="text-xl font-semibold text-foreground">{template.name}</h1> : null}
      </div>
      {template ? (
        <template.Designer onUseAsAd={canUseAsAd ? useAsAd : undefined} />
      ) : (
        <p className="text-sm text-muted">That template doesn&rsquo;t exist.</p>
      )}
    </div>
  );
}
