import { notFound } from "next/navigation";

import { TrainingRoom } from "@repo/ui/business-chat/TrainingRoom";
import { HomeHero } from "@repo/ui/home/HomeBits";
import { getTraining } from "@repo/lib/business-messages/training";
import { messagesOn } from "@repo/lib/business-messages/server";
import { isPro } from "@repo/lib/pro/core";
import { proStatus } from "@repo/lib/pro/server";
import { requireStudio } from "@repo/lib/studios/server";

export const metadata = { title: "Train Sales Ai Agent" };

// Teach Alexis the business's facts and rename her (packages/lib/business-messages/training.ts). Pro, with Messages.
export default async function AssistantPage() {
  const { studio, session } = await requireStudio("clients");
  if (!(await messagesOn(studio.id))) {
    if (isPro(await proStatus(studio.id))) notFound();
    return <HomeHero title="Train your sales assistant" text="Teach Alexis your studio, locations, prices and FAQs so she answers leads well — and give her your own name." cta={{ label: "Get Pro", href: "/studio/pro" }} />;
  }
  return <TrainingRoom initial={await getTraining({ side: "business", studio, clientId: session.client_id, name: session.name })} />;
}
