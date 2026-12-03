import Link from "next/link";
import { redirect } from "next/navigation";

import { DataTable } from "@repo/ui/DataTable";
import { RowsSkeleton } from "@repo/ui/skeletons/blocks";
import { Loading } from "@repo/ui/skeletons/Loading";
import { requireDashboard } from "@repo/lib/auth/session";
import { managedBusinesses } from "@repo/lib/managed/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Managed ads & leads" };

// Ads & Social → Managed ads & leads (packages/lib/managed): the businesses that
// handed their ads and lead chats to the Aming team, and what needs doing. Boss only.
export default async function ManagedPage() {
  const session = await requireDashboard();
  if (!session.isBoss) redirect("/dashboard");
  return (
    <Loading skeleton={<RowsSkeleton />}>
      <List />
    </Loading>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Kampala" });

async function List() {
  const rows = await managedBusinesses();
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.tenantId}
      emptyMessage="No business has handed over its ads and leads yet."
      columns={[
        { key: "name", header: "Business", render: (r) => <Link href={`/dashboard/managed/${r.tenantId}`} className="font-medium text-brand-600 hover:underline">{r.name}</Link> },
        { key: "waiting", header: "Waiting", align: "right", render: (r) => (r.waiting ? <span className="font-semibold text-error-600">{r.waiting}</span> : 0) },
        { key: "openLeads", header: "Open leads", align: "right", render: (r) => r.openLeads },
        { key: "liveAds", header: "Live ads", align: "right", render: (r) => r.liveAds },
        { key: "since", header: "Managed since", render: (r) => <span className="text-muted">{day(r.since)}</span> },
      ]}
    />
  );
}
