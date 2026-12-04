import { notFound } from "next/navigation";

import { AdTemplateCustomizer } from "@repo/ui/ads/AdTemplateCustomizer";
import { adsShown } from "@repo/lib/ads/server";
import { requireStudio } from "@repo/lib/studios/server";

export const metadata = { title: "Customise flyer · Ads templates" };

// One flyer template's own customiser page (packages/ui/ads/AdTemplateCustomizer):
// design the flyer on a page of its own, then download it or use it as an ad.
export default async function AdTemplatePage({ params }: { params: Promise<{ template: string }> }) {
  const caller = await requireStudio("catalog");
  if (!(await adsShown(caller.studio.id))) notFound();
  const { template } = await params;
  return <AdTemplateCustomizer templateId={template} canUseAsAd={caller.access.owner} />;
}
