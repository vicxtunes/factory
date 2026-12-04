import { notFound } from "next/navigation";

import { StudioAds } from "@repo/ui/ads/StudioAds";
import { OptInCard } from "@repo/ui/managed/OptInCard";
import { adsPageData, adsShown } from "@repo/lib/ads/server";
import { managedSince } from "@repo/lib/managed/server";
import { requireStudio } from "@repo/lib/studios/server";

export const metadata = { title: "Ads · Social Media" };

// Ads on Facebook and Instagram from Aming's Page, leading to the business's page (packages/lib/ads).
// Until Aming's ad account is connected, new ads are practice ones (nothing goes to Meta, no money moves).
export default async function AdsPage() {
  const caller = await requireStudio("catalog");
  if (!(await adsShown(caller.studio.id))) notFound();
  // The owner can hand running ads and answering leads to the Aming team (packages/lib/managed).
  return (
    <div className="space-y-4">
      {caller.access.owner ? <OptInCard since={await managedSince(caller.studio.id)} /> : null}
      {/* The page arrives with its ads: no wait behind the browser's other requests. */}
      <StudioAds initial={await adsPageData(caller)} />
    </div>
  );
}
