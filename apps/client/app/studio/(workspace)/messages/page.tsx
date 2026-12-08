import { BusinessMessages } from "@repo/ui/business-chat/BusinessMessages";
import { requireStudio } from "@repo/lib/studios/server";

import { tierGate } from "../../_workspace/gate";

export const metadata = { title: "Messages" };

// The business's chats with its clients (packages/lib/business-messages): Pro only.
export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { studio } = await requireStudio("clients");
  const wall = await tierGate(studio.id, "pro");
  if (wall) return wall;
  const { c } = await searchParams;
  return <BusinessMessages slug={null} startWith={c ?? null} />;
}
