import { notFound, permanentRedirect, redirect } from "next/navigation";

import { AdRoom } from "@repo/ui/business-chat/AdRoom";
import { pinnedAd } from "@repo/lib/ads/server";
import { leadAssistantOn } from "@repo/lib/business-messages/leads";
import { messagesOn } from "@repo/lib/business-messages/server";
import { studioAccess } from "@repo/lib/studio-access/server";
import { portalClient, studioAtSlug } from "@repo/lib/studio-portal/server";

import { StudioShell } from "../../studio-shell";

// Where an ad leads (owner, 2026-11-29: "take these people direct into a chat room with Alexis
// ready, the ad pinned with its price and info"): the ad at the top, Alexis greeting them, one box
// to write. Their first message starts the lead and Alexis sells from there.

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function AdRoomPage({ params, searchParams }: { params: Promise<{ slug: string; adId: string }>; searchParams: Promise<{ via?: string }> }) {
  const { slug: raw, adId } = await params;
  const { via } = await searchParams;
  const slug = decodeURIComponent(raw);
  const at = await studioAtSlug(slug);
  if (!at) notFound();
  if (at.redirectTo) permanentRedirect(`/${at.redirectTo}/ad/${adId}`);
  // A business that doesn't take messages: its page.
  if (!(await messagesOn(at.studio.id))) redirect(`/${slug}`);
  const ad = await pinnedAd(at.studio, adId);
  if (!ad) redirect(`/${slug}`);
  const [me, logoUrl, alexis] = await Promise.all([portalClient(at.studio.id), studioAccess.logoUrl(at.studio.logoKey), leadAssistantOn(at.studio.id).catch(() => false)]);
  return (
    <StudioShell studio={{ name: at.studio.name, logoUrl, slug }} signedInAs={me?.name ?? null} title={ad.title}>
      <AdRoom slug={slug} studioName={at.studio.name} logoUrl={logoUrl} ad={ad} signedIn={!!me} askContact={!alexis} share={via === "share"} />
    </StudioShell>
  );
}
