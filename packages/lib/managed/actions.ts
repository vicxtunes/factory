"use server";

// The browser's entry points to managed ads & leads (./core.ts). The owner
// turns the service on or off from its Social area; the Aming team (boss only)
// answers leads and runs ads from the factory admin.

import { revalidatePath } from "next/cache";

import { requireBoss } from "@repo/lib/auth/session";
import { type Result } from "@repo/lib/kernel/core";
import { runAction } from "@repo/lib/kernel/server/action";
import { requireStudio } from "@repo/lib/studios/server";

import { ManagedError } from "./core";
import { managedPauseAd, managedReply, managedSetAssistant, managedStopAd, setManaged } from "./server";

const MANAGED = (tenantId: string) => `/dashboard/managed/${tenantId}`;

/** The owner hands its ads & leads to Aming, or takes them back. */
export async function setManagedService(on: unknown): Promise<Result> {
  return runAction("managed", async () => {
    const { studio, session, access } = await requireStudio("clients");
    if (!access.owner) throw new ManagedError("Only the business's owner can change this.");
    await setManaged(studio, session.client_id, on === true);
    revalidatePath("/studio/social", "layout");
  });
}

// ── The Aming team (boss only) ──────────────────────────────────────────────

/** Answers a managed business's lead chat as the business. */
export async function replyAsBusiness(tenantId: unknown, chatId: unknown, body: unknown): Promise<Result> {
  return runAction("managed", async () => {
    const session = await requireBoss();
    await managedReply(tenantId, chatId, body, session.userId);
    revalidatePath(MANAGED(String(tenantId)));
  });
}

/** Hands a chat to Alexis, or takes it back. */
export async function setChatAssistant(tenantId: unknown, chatId: unknown, paused: unknown): Promise<Result> {
  return runAction("managed", async () => {
    await requireBoss();
    await managedSetAssistant(tenantId, chatId, paused === true);
    revalidatePath(MANAGED(String(tenantId)));
  });
}

export async function pauseBusinessAd(tenantId: unknown, adId: unknown, paused: unknown): Promise<Result> {
  return runAction("managed", async () => {
    await requireBoss();
    await managedPauseAd(tenantId, adId, paused === true);
    revalidatePath(MANAGED(String(tenantId)));
  });
}

export async function stopBusinessAd(tenantId: unknown, adId: unknown): Promise<Result> {
  return runAction("managed", async () => {
    await requireBoss();
    await managedStopAd(tenantId, adId);
    revalidatePath(MANAGED(String(tenantId)));
  });
}
