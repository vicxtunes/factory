import { redirect } from "next/navigation";

import { DataTable } from "@repo/ui/DataTable";
import { RowsSkeleton } from "@repo/ui/skeletons/blocks";
import { Loading } from "@repo/ui/skeletons/Loading";
import { BetaToggle } from "@repo/ui/studios/BetaToggle";
import { getDashboardSession, sessionCan } from "@repo/lib/auth/session";
import { betaIds } from "@repo/lib/beta/server";
import { studios } from "@repo/lib/studios/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Beta access" };

// People → Beta access (packages/lib/beta): the whitelist of businesses that get
// new features (Messages, Social, Ads, Training Room) before public release.
export default async function BetaPage() {
  if (!sessionCan(await getDashboardSession(), "studios", "manage")) redirect("/dashboard");
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Businesses in the beta get new features early — before they open to everyone. Add a business to let it test Messages, Social, Ads and the Training Room.</p>
      <Loading skeleton={<RowsSkeleton />}>
        <List />
      </Loading>
    </div>
  );
}

async function List() {
  const [list, beta] = await Promise.all([studios.list(), betaIds()]);
  const rows = list
    .map((s) => ({ id: s.id, name: s.name, ownerName: s.ownerName, on: beta.has(s.id) }))
    .sort((a, b) => Number(b.on) - Number(a.on) || a.name.localeCompare(b.name));
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.id}
      emptyMessage="No businesses yet."
      columns={[
        { key: "name", header: "Business", render: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-muted">{r.ownerName}</p></div> },
        { key: "on", header: "Beta", render: (r) => <span className={r.on ? "text-sm font-medium text-success-600 dark:text-success-400" : "text-sm text-muted"}>{r.on ? "In the beta" : "—"}</span> },
        { key: "toggle", header: "", align: "right", render: (r) => <BetaToggle studioId={r.id} on={r.on} /> },
      ]}
    />
  );
}
