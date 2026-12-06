import { TrainingRoom } from "@repo/ui/business-chat/TrainingRoom";
import { getTraining } from "@repo/lib/business-messages/training";
import { requireStudio } from "@repo/lib/studios/server";

import { tierGate } from "../../_workspace/gate";

export const metadata = { title: "Train Sales Ai Agent" };

// Teach Alexis the business's facts and rename her (packages/lib/business-messages/training.ts). Pro only.
export default async function AssistantPage() {
  const { studio, session } = await requireStudio("clients");
  const wall = await tierGate(studio.id, "pro");
  if (wall) return wall;
  return <TrainingRoom initial={await getTraining({ side: "business", studio, clientId: session.client_id, name: session.name })} />;
}
