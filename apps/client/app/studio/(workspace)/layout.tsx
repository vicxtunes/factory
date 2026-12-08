import { adsShown } from "@repo/lib/ads/server";
import { tierOf } from "@repo/lib/pro/server";
import { studioAccess } from "@repo/lib/studio-access/server";
import { portal } from "@repo/lib/studio-portal/server";
import { StudioSwitcher } from "@repo/ui/studios/StudioSwitcher";
import { requireStudio, studiosOf } from "@repo/lib/studios/server";

import { BrandStyle } from "../../brand-style";
import { STUDIO_NAV } from "../_workspace/nav";
import { StudioShell } from "../_workspace/shell";

export const dynamic = "force-dynamic";

// The pages a Free business keeps: its public page and catalog. Everything else
// in the workspace is Studio Management (Basic+) or a Pro feature.
const FREE_PAGES = new Set(["/studio", "/studio/profile", "/studio/offerings", "/studio/products", "/studio/showroom", "/studio/pro", "/studio/billing"]);
const ALL_PAGES = STUDIO_NAV.flatMap((s) => s.items.map((i) => i.href));

// Every My Studio page, in the studio's own workspace and color (apart from
// the Aming marketplace). The studio is created the first time any of these
// pages opens; until Aming approves it, requireStudio sends the owner to
// /studio/welcome.
// A team member sees the menu for what they were given; the plan decides which
// pages the business has at all (packages/lib/pro: effectiveTier).
export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const { session, studio, access } = await requireStudio("anyone");
  const [slug, logoUrl, { owned, working }, tier, ads] = await Promise.all([
    portal.currentSlug(studio.id),
    studioAccess.logoUrl(studio.logoKey),
    studiosOf(session.client_id),
    tierOf(studio.id),
    adsShown(studio.id).catch(() => false),
  ]);
  const pro = tier === "pro";
  // An account that owns a business and works for others (or works for several) chooses which one this device is in.
  const options = [...(owned ? [{ value: "own", label: `${owned.name} (yours)` }] : []), ...working.map((w) => ({ value: w.studio.id, label: w.studio.name }))];
  return (
    <>
      <BrandStyle color={studio.brandColor} />
      <StudioShell
        brand={{ name: studio.name, logoUrl, publicHref: slug ? `/${slug}` : null }}
        user={{ name: session.name, avatarUrl: session.avatarUrl }}
        access={access}
        // Free: only its public page and catalog. Basic+: Studio Management. Pro: social, ads, teams.
        // Ads also need the boss's ad account (adsShown), so Pro alone doesn't show them.
        hide={[
          ...(tier === "free" ? ALL_PAGES.filter((h) => !FREE_PAGES.has(h)) : []),
          ...(pro ? [] : ["/studio/team", "/studio/messages", "/studio/leads", "/studio/assistant", "/studio/social", "/studio/social/inbox", "/studio/social/results", "/studio/social/pages"]),
          ...(ads ? [] : ["/studio/social/ads", "/studio/social/templates"]),
        ]}
        switcher={options.length > 1 ? <StudioSwitcher options={options} current={access.owner ? "own" : studio.id} /> : null}
      >
        {children}
      </StudioShell>
    </>
  );
}
