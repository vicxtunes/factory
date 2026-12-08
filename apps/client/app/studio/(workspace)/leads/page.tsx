import { Leads } from "@repo/ui/business-chat/Leads";
import { leadsPageData } from "@repo/lib/business-messages/leads";
import { requireStudio } from "@repo/lib/studios/server";

import { tierGate } from "../../_workspace/gate";

export const metadata = { title: "Leads" };

// People who wrote from the business's page or its ads (packages/lib/business-messages/leads.ts): Pro only.
export default async function LeadsPage() {
  const { studio, session } = await requireStudio("clients");
  const wall = await tierGate(studio.id, "pro");
  if (wall) return wall;
  // The page arrives with its leads and credits: no wait behind the browser's other requests.
  return <Leads initial={await leadsPageData({ side: "business", studio, clientId: session.client_id, name: session.name })} />;
}
