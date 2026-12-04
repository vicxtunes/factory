import { redirect } from "next/navigation";

import { FlyerCustomizer } from "@repo/ui/managed/FlyerCustomizer";
import { requireDashboard } from "@repo/lib/auth/session";
import { managedBusinesses } from "@repo/lib/managed/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Customise flyer · Flyer templates" };

// One flyer template's customiser for a managed business (packages/ui/managed/FlyerCustomizer). Boss only.
export default async function ManagedFlyerPage({ params }: { params: Promise<{ tenant: string; template: string }> }) {
  const session = await requireDashboard();
  if (!session.isBoss) redirect("/dashboard");
  const { tenant, template } = await params;
  // Only a business the team actually manages.
  const businesses = await managedBusinesses();
  if (!businesses.some((b) => b.tenantId === tenant)) redirect("/dashboard/flyer-templates");
  return <FlyerCustomizer tenantId={tenant} templateId={template} />;
}
