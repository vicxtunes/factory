"use server";

// Aming's studio admin toggles a business's beta access (apps/factory studio page).

import { revalidatePath } from "next/cache";

import { getDashboardSession, sessionCan } from "@repo/lib/auth/session";
import { AppError, parseInput, type Result } from "@repo/lib/kernel/core";
import { runAction } from "@repo/lib/kernel/server/action";
import { studioIdSchema } from "@repo/lib/studios/core";

import { setBeta } from "./server";

export async function setStudioBeta(studioId: unknown, on: unknown): Promise<Result> {
  return runAction("beta", async () => {
    if (!sessionCan(await getDashboardSession(), "studios", "manage")) throw new AppError("You don't have access to this. Ask the boss.");
    const id = parseInput(studioIdSchema, studioId);
    await setBeta(id, on === true);
    revalidatePath(`/dashboard/studios/${id}`);
  });
}
