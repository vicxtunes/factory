import { redirect } from "next/navigation";

import { FlyerWorkspace } from "@repo/ui/managed/FlyerWorkspace";
import { requireDashboard } from "@repo/lib/auth/session";
import { managedBusinesses } from "@repo/lib/managed/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Flyer templates" };

// The team's one place to make flyers for managed businesses (packages/lib/managed). Boss only.
export default async function FlyerTemplatesPage() {
  const session = await requireDashboard();
  if (!session.isBoss) redirect("/dashboard");
  const businesses = await managedBusinesses();
  return <FlyerWorkspace businesses={businesses.map((b) => ({ tenantId: b.tenantId, name: b.name }))} />;
}
