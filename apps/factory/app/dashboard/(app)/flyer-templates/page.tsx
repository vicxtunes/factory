import { redirect } from "next/navigation";

import { FlyerWorkspace } from "@repo/ui/managed/FlyerWorkspace";
import { requireDashboard } from "@repo/lib/auth/session";
import { managedBusinesses } from "@repo/lib/managed/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Flyer templates" };

// The team's one place to make flyers for managed businesses (packages/lib/managed). Boss only.
export default async function FlyerTemplatesPage({ searchParams }: { searchParams: Promise<{ tenant?: string }> }) {
  const session = await requireDashboard();
  if (!session.isBoss) redirect("/dashboard");
  const businesses = await managedBusinesses();
  const list = businesses.map((b) => ({ tenantId: b.tenantId, name: b.name }));
  // Restore the chosen business when a customiser page links back here.
  const { tenant } = await searchParams;
  const initialTenant = list.some((b) => b.tenantId === tenant) ? tenant : "";
  return <FlyerWorkspace businesses={list} initialTenant={initialTenant} />;
}
