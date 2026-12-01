import { notFound } from "next/navigation";

import { AdTemplates } from "@repo/ui/ads/AdTemplates";
import { adsShown } from "@repo/lib/ads/server";
import { requireStudio } from "@repo/lib/studios/server";

export const metadata = { title: "Ads templates · Social Media" };

// Ready-made designs for ads (packages/ui/ads/AdTemplates): for businesses with Ads; only the owner uses one as an ad.
export default async function AdTemplatesPage() {
  const caller = await requireStudio("catalog");
  if (!(await adsShown(caller.studio.id))) notFound();
  return <AdTemplates canUseAsAd={caller.access.owner} />;
}
