"use server";

// The browser's entry points to managed ads & leads (./core.ts). The owner
// turns the service on or off from its Social area; the Aming team (boss only)
// answers leads and runs ads from the factory admin.

import { revalidatePath } from "next/cache";

import type { AdInterest, AdPlace } from "@repo/lib/ads/core";
import { searchInterests, searchPlaces, type NewAd, type PriceListData } from "@repo/lib/ads/server";
import { requireBoss } from "@repo/lib/auth/session";
import { parseInput, type Result } from "@repo/lib/kernel/core";
import { runAction } from "@repo/lib/kernel/server/action";
import { uploadConfirmSchema, uploadStartSchema, type UploadTicket } from "@repo/lib/photos/core";
import { requireStudio } from "@repo/lib/studios/server";

import { ManagedError } from "./core";
import { managedAdSetup, managedConfirmUpload, managedCreateLinkAd, managedFlyerAlbum, managedFlyerPhotos, managedPauseAd, managedPriceList, managedReply, managedSetAssistant, managedStartAd, managedStartUpload, managedStopAd, setManaged, type ManagedAdSetup } from "./server";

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

// ── Starting an ad for the business ─────────────────────────────────────────

export async function businessAdSetup(tenantId: unknown): Promise<Result<ManagedAdSetup>> {
  return runAction("managed", async () => {
    await requireBoss();
    return managedAdSetup(tenantId);
  });
}

export async function findAdPlaces(q: unknown): Promise<Result<AdPlace[]>> {
  return runAction("managed", async () => {
    await requireBoss();
    return searchPlaces(String(q ?? ""));
  });
}

export async function findAdInterests(q: unknown): Promise<Result<AdInterest[]>> {
  return runAction("managed", async () => {
    await requireBoss();
    return searchInterests(String(q ?? ""));
  });
}

export async function startBusinessAd(tenantId: unknown, input: NewAd): Promise<Result<{ id: string; awaitingPayment: boolean; total: number }>> {
  return runAction("managed", async () => {
    const session = await requireBoss();
    const started = await managedStartAd(tenantId, input, { id: session.userId, name: session.fullName ?? "Aming" });
    revalidatePath(MANAGED(String(tenantId)));
    return started;
  });
}

/** A link ad for the business, shared off Facebook (TikTok, a bio, a status). */
export async function createBusinessLinkAd(tenantId: unknown, input: { serviceSlug: string | null; title: string; body: string; albumId: string; photoId: string }): Promise<Result<{ id: string; link: string }>> {
  return runAction("managed", async () => {
    const session = await requireBoss();
    const made = await managedCreateLinkAd(tenantId, {
      serviceSlug: input.serviceSlug || null,
      title: String(input.title ?? ""),
      body: String(input.body ?? ""),
      albumId: String(input.albumId ?? ""),
      photoId: String(input.photoId ?? ""),
    }, { id: session.userId, name: session.fullName ?? "Aming" });
    revalidatePath(MANAGED(String(tenantId)));
    return made;
  });
}

// ── Ad templates for the business (the price-list flyer) ────────────────────

export async function businessPriceList(tenantId: unknown): Promise<Result<PriceListData>> {
  return runAction("managed", async () => {
    await requireBoss();
    return managedPriceList(tenantId);
  });
}

export async function businessFlyerPhotos(tenantId: unknown): Promise<Result<Awaited<ReturnType<typeof managedFlyerPhotos>>>> {
  return runAction("managed", async () => {
    await requireBoss();
    return managedFlyerPhotos(tenantId);
  });
}

export async function businessFlyerAlbum(tenantId: unknown): Promise<Result<string>> {
  return runAction("managed", async () => {
    await requireBoss();
    return managedFlyerAlbum(tenantId);
  });
}

export async function startFlyerUpload(tenantId: unknown, input: unknown): Promise<Result<UploadTicket[]>> {
  return runAction("managed", async () => {
    await requireBoss();
    const { albumId, files } = parseInput(uploadStartSchema, input);
    return managedStartUpload(tenantId, albumId, files);
  });
}

export async function confirmFlyerUpload(tenantId: unknown, input: unknown): Promise<Result> {
  return runAction("managed", async () => {
    await requireBoss();
    await managedConfirmUpload(tenantId, parseInput(uploadConfirmSchema, input));
  });
}
