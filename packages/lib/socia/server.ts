import "server-only";

// Socia's database + Zernio side (./core.ts). Each Socia client is one Zernio
// profile (made lazily on first connect); its pages live in Zernio and are read
// fresh, while its posts are kept here so the list and statuses don't depend on
// Zernio. Posting reuses packages/lib/social/zernio.ts. No Pro/tenant gating —
// Socia clients are Aming's own managed accounts, not platform tenants.

import { randomUUID } from "crypto";

import type { PostMedia as ZMedia } from "@repo/lib/social/core";
import * as z from "@repo/lib/social/zernio";
import { safeStorageSegment } from "@repo/lib/storage/client";
import { createAdminClient } from "@repo/lib/supabase/admin";

import {
  CLIENT_COLUMNS,
  clientColumns,
  clientOf,
  POST_COLUMNS,
  postOf,
  postProblem,
  SociaError,
  zeroMetrics,
  type Account,
  type ClientInput,
  type PostInput,
  type PostMediaType,
  type PostMetrics,
  type PostStatus,
  type SociaClient,
  type SociaPost,
  type MusicTrack,
} from "./core";

const db = () => createAdminClient();

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not ${what}: ${error.message}`);
}

// ---- Clients ----

export async function listClients(): Promise<SociaClient[]> {
  const { data, error } = await db().from("socia_clients").select(CLIENT_COLUMNS).order("name");
  if (error) fail("read clients", error);
  return data.map(clientOf);
}

async function clientById(id: string): Promise<SociaClient> {
  const { data, error } = await db().from("socia_clients").select(CLIENT_COLUMNS).eq("id", id).maybeSingle();
  if (error) fail("read the client", error);
  if (!data) throw new SociaError("That client doesn't exist.");
  return clientOf(data);
}

export async function createClient(input: ClientInput, createdBy: string): Promise<SociaClient> {
  const { data, error } = await db()
    .from("socia_clients")
    .insert({ ...clientColumns(input), created_by: createdBy })
    .select(CLIENT_COLUMNS)
    .single();
  if (error) fail("add the client", error);
  return clientOf(data);
}

export async function updateClient(id: string, patch: Partial<ClientInput>): Promise<SociaClient> {
  const { data, error } = await db()
    .from("socia_clients")
    .update({ ...clientColumns(patch), updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(CLIENT_COLUMNS)
    .maybeSingle();
  if (error) fail("save the client", error);
  if (!data) throw new SociaError("That client doesn't exist.");
  return clientOf(data);
}

/** Removes a client: disconnects its pages (stops Zernio billing) and drops its
 *  not-yet-posted Zernio posts, then deletes it (posts cascade in the DB). */
export async function deleteClient(id: string): Promise<void> {
  const { data } = await db()
    .from("socia_clients")
    .select("zernio_profile_id")
    .eq("id", id)
    .maybeSingle<{ zernio_profile_id: string | null }>();
  const profileId = data?.zernio_profile_id;

  if (profileId && z.zernioReady()) {
    // Drop scheduled/posting Zernio posts first, then disconnect every page.
    const open = await db()
      .from("socia_posts")
      .select("zernio_post_id")
      .eq("client_id", id)
      .in("status", ["scheduled", "posting"])
      .not("zernio_post_id", "is", null);
    for (const r of open.data ?? []) {
      if (r.zernio_post_id) await z.deletePost(r.zernio_post_id).catch(() => {});
    }
    for (const a of await z.listAccounts(profileId)) await z.disconnectAccount(a._id).catch(() => {});
  }

  const { error } = await db().from("socia_clients").delete().eq("id", id);
  if (error) fail("delete the client", error);
}

// ---- Pages (Zernio accounts) ----

/** The client's Zernio profile, made the first time it's needed. */
async function profileOf(clientId: string): Promise<string> {
  const client = await clientById(clientId);
  const { data } = await db()
    .from("socia_clients")
    .select("zernio_profile_id")
    .eq("id", clientId)
    .single<{ zernio_profile_id: string | null }>();
  if (data?.zernio_profile_id) return data.zernio_profile_id;

  const profileId = await z.createProfile(clientId, client.name);
  const { error } = await db().from("socia_clients").update({ zernio_profile_id: profileId }).eq("id", clientId);
  if (error) fail("save the Zernio profile", error);
  return profileId;
}

const toAccount = (clientId: string, a: z.ZAccount): Account => ({
  id: a._id,
  clientId,
  platform: a.platform,
  handle: a.username || a.displayName || "",
  displayName: a.displayName || a.username || "",
  followers: a.followersCount ?? 0,
  profilePicture: a.profilePicture ?? null,
  profileUrl: a.profileUrl ?? null,
  needsReconnect: !a.isActive || !!a.needsReconnection,
  connectedAt: null,
});

export async function clientAccounts(clientId: string): Promise<Account[]> {
  const { data } = await db()
    .from("socia_clients")
    .select("zernio_profile_id")
    .eq("id", clientId)
    .maybeSingle<{ zernio_profile_id: string | null }>();
  if (!data?.zernio_profile_id) return [];
  return (await z.listAccounts(data.zernio_profile_id)).map((a) => toAccount(clientId, a));
}

/** Every page across all Socia clients, for the dashboard. */
export async function allAccounts(): Promise<Account[]> {
  const { data, error } = await db()
    .from("socia_clients")
    .select("id, zernio_profile_id")
    .not("zernio_profile_id", "is", null)
    .returns<{ id: string; zernio_profile_id: string }[]>();
  if (error) fail("read clients", error);
  const lists = await Promise.all(
    data.map(async (c) => (await z.listAccounts(c.zernio_profile_id)).map((a) => toAccount(c.id, a))),
  );
  return lists.flat();
}

/** Zernio sign-in link to connect (or reconnect) a page for the client. */
export async function connectLink(clientId: string, platform: string, back: string): Promise<string> {
  const profileId = await profileOf(clientId);
  return z.connectUrl(profileId, platform, back);
}

/** The Socia client whose Zernio profile owns this account, or throws. */
async function clientOfAccount(accountId: string): Promise<string> {
  const { data } = await db()
    .from("socia_clients")
    .select("id, zernio_profile_id")
    .not("zernio_profile_id", "is", null)
    .returns<{ id: string; zernio_profile_id: string }[]>();
  for (const c of data ?? []) {
    const accounts = await z.listAccounts(c.zernio_profile_id);
    if (accounts.some((a) => a._id === accountId)) return c.id;
  }
  throw new SociaError("That page isn't connected to a Socia client.");
}

export async function disconnectAccount(accountId: string): Promise<void> {
  await clientOfAccount(accountId); // guards: must belong to a Socia client
  await z.disconnectAccount(accountId);
}

/** Trending TikTok sounds for one of our clients' TikTok pages. */
export async function musicTracks(accountId: string): Promise<MusicTrack[]> {
  await clientOfAccount(accountId); // guards: must belong to a Socia client
  return z.tiktokTracks(accountId);
}

// ---- Media (photos & videos for posts) ----

// Reuses the public social-media bucket so Zernio can fetch the files.
const MEDIA_BUCKET = "social-media";
const VIDEO_EXT = new Set(["mp4", "mov", "webm", "m4v", "avi", "mkv"]);

export interface MediaUpload {
  uploadUrl: string;
  /** Bucket + path + token for the Supabase SDK's uploadToSignedUrl. */
  bucket: string;
  path: string;
  token: string;
  publicUrl: string;
  type: PostMediaType;
}

/** A one-time signed upload the app sends a photo/video to (via the Supabase
 *  SDK's uploadToSignedUrl: bucket + path + token), with the public URL to then
 *  attach to a post. */
export async function createMediaUpload(fileName: string): Promise<MediaUpload> {
  const safe = safeStorageSegment(fileName);
  const path = `socia/${randomUUID()}/${safe}`;
  const ext = safe.includes(".") ? safe.slice(safe.lastIndexOf(".") + 1).toLowerCase() : "";
  const type: PostMediaType = VIDEO_EXT.has(ext) ? "video" : "image";

  const { data, error } = await db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new SociaError("Couldn't start the upload. Try again.");

  return {
    uploadUrl: data.signedUrl,
    bucket: MEDIA_BUCKET,
    path: data.path,
    token: data.token,
    publicUrl: db().storage.from(MEDIA_BUCKET).getPublicUrl(data.path).data.publicUrl,
    type,
  };
}

// ---- Posts ----

function statusOf(zStatus: string, fallback: PostStatus): PostStatus {
  switch (zStatus) {
    case "scheduled":
    case "pending_approval":
      return "scheduled";
    case "publishing":
      return "posting";
    case "published":
      return "posted";
    case "partial":
      return "partial";
    case "failed":
      return "failed";
    default:
      return fallback;
  }
}

export async function listPosts(clientId?: string): Promise<SociaPost[]> {
  let q = db().from("socia_posts").select(POST_COLUMNS);
  if (clientId) q = q.eq("client_id", clientId);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(300);
  if (error) fail("read posts", error);
  return (data as unknown[]).map((r) => postOf(r as Parameters<typeof postOf>[0]));
}

/** Resolves the chosen account ids to their platform + name from Zernio, and
 *  rejects any that aren't the client's connected pages. */
async function targetsFor(clientId: string, accountIds: string[]) {
  const accounts = await clientAccounts(clientId);
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const targets = accountIds.map((id) => {
    const a = byId.get(id);
    if (!a) throw new SociaError("One of the chosen pages isn't connected to this client.");
    return { accountId: a.id, platform: a.platform, name: a.displayName };
  });
  return targets;
}

const zMedia = (media: PostInput["media"]): ZMedia[] => media.map((m) => ({ url: m.url, type: m.type }));

// Music is a TikTok sound, so it rides only on TikTok targets.
const zTargets = (
  targets: { accountId: string; platform: string }[],
  music: PostInput["music"],
) =>
  targets.map((t) => ({
    accountId: t.accountId,
    platform: t.platform,
    music: t.platform === "tiktok" ? music : null,
  }));

export async function createPost(input: PostInput, createdByName: string): Promise<SociaPost> {
  const targets = await targetsFor(input.clientId, input.accountIds);
  // A draft may be incomplete; only a post that actually goes out must pass the rules.
  if (input.when !== "draft") {
    const problem = postProblem(targets.map((t) => t.platform), input.caption, input.media);
    if (problem) throw new SociaError(problem);
  }

  const row: Record<string, unknown> = {
    client_id: input.clientId,
    caption: input.caption,
    media: input.media,
    accounts: targets,
    music: input.music,
    created_by_name: createdByName,
    scheduled_at: input.when === "schedule" ? input.scheduledAt : null,
    status: "draft",
  };

  if (input.when !== "draft") {
    const profileId = await profileOf(input.clientId);
    // Insert first so we have our id to hand Zernio as externalId.
    const { data: created, error } = await db().from("socia_posts").insert(row).select("id").single();
    if (error) fail("save the post", error);
    const ourId = created.id as string;
    const zp = await z.createPost({
      profileId,
      caption: input.caption,
      media: zMedia(input.media),
      targets: zTargets(targets, input.music),
      scheduledAt: input.when === "schedule" ? input.scheduledAt : null,
      ourId,
    });
    const status = statusOf(zp.status, input.when === "schedule" ? "scheduled" : "posting");
    const results = z.resultsOf(zp);
    const { data, error: e } = await db()
      .from("socia_posts")
      .update({
        status,
        zernio_post_id: zp._id,
        results,
        posted_at: status === "posted" ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", ourId)
      .select(POST_COLUMNS)
      .single();
    if (e) fail("save the post", e);
    return postOf(data as Parameters<typeof postOf>[0]);
  }

  const { data, error } = await db().from("socia_posts").insert(row).select(POST_COLUMNS).single();
  if (error) fail("save the post", error);
  return postOf(data as Parameters<typeof postOf>[0]);
}

export async function updatePost(id: string, input: PostInput): Promise<SociaPost> {
  const { data: existing } = await db()
    .from("socia_posts")
    .select("id, client_id, status, zernio_post_id")
    .eq("id", id)
    .maybeSingle<{ id: string; client_id: string; status: PostStatus; zernio_post_id: string | null }>();
  if (!existing) throw new SociaError("That post doesn't exist.");
  if (existing.status !== "draft" && existing.status !== "scheduled") {
    throw new SociaError("Only a draft or scheduled post can be edited.");
  }

  const targets = await targetsFor(input.clientId, input.accountIds);
  if (input.when !== "draft") {
    const problem = postProblem(targets.map((t) => t.platform), input.caption, input.media);
    if (problem) throw new SociaError(problem);
  }

  const patch: Record<string, unknown> = {
    caption: input.caption,
    media: input.media,
    accounts: targets,
    music: input.music,
    scheduled_at: input.when === "schedule" ? input.scheduledAt : null,
    updated_at: new Date().toISOString(),
  };

  if (input.when === "draft") {
    if (existing.zernio_post_id) await z.deletePost(existing.zernio_post_id).catch(() => {});
    patch.status = "draft";
    patch.zernio_post_id = null;
    patch.results = [];
  } else {
    const profileId = await profileOf(input.clientId);
    const body = {
      profileId,
      caption: input.caption,
      media: zMedia(input.media),
      targets: zTargets(targets, input.music),
      scheduledAt: input.when === "schedule" ? input.scheduledAt : null,
      ourId: id,
    };
    const zp = existing.zernio_post_id
      ? await z.updatePost(existing.zernio_post_id, body)
      : await z.createPost(body);
    patch.status = statusOf(zp.status, input.when === "schedule" ? "scheduled" : "posting");
    patch.zernio_post_id = zp._id;
    patch.results = z.resultsOf(zp);
    if (patch.status === "posted") patch.posted_at = new Date().toISOString();
  }

  const { data, error } = await db().from("socia_posts").update(patch).eq("id", id).select(POST_COLUMNS).single();
  if (error) fail("save the post", error);
  return postOf(data as Parameters<typeof postOf>[0]);
}

export async function deletePost(id: string): Promise<void> {
  const { data } = await db()
    .from("socia_posts")
    .select("status, zernio_post_id")
    .eq("id", id)
    .maybeSingle<{ status: PostStatus; zernio_post_id: string | null }>();
  if (!data) return;
  if (data.zernio_post_id && (data.status === "scheduled" || data.status === "posting")) {
    await z.deletePost(data.zernio_post_id).catch(() => {});
  }
  const { error } = await db().from("socia_posts").delete().eq("id", id);
  if (error) fail("delete the post", error);
}

/** Asks Zernio how due/posting posts went, in case its webhook never arrived. */
export async function refreshOpenPosts(): Promise<void> {
  if (!z.zernioReady()) return;
  const { data, error } = await db()
    .from("socia_posts")
    .select("id, zernio_post_id, status")
    .in("status", ["scheduled", "posting"])
    .not("zernio_post_id", "is", null)
    .or(`scheduled_at.is.null,scheduled_at.lte.${new Date().toISOString()}`)
    .limit(100);
  if (error) fail("read open posts", error);
  for (const r of data) {
    const p = await z.getPost(r.zernio_post_id!);
    if (!p) continue;
    const status = statusOf(p.status, r.status as PostStatus);
    const results = z.resultsOf(p);
    const err = status === "failed" || status === "partial" ? results.find((x) => x.error)?.error ?? null : null;
    await db()
      .from("socia_posts")
      .update({
        status,
        results,
        error: err,
        posted_at: status === "posted" ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", r.id);
  }
}

// ---- Follower snapshots (daily cron) ----

/** One row per page per day, so the app can chart follower growth. Safe to call
 *  often: it does the work (and the Zernio reads) only once a day. */
export async function snapshotFollowers(): Promise<void> {
  if (!z.zernioReady()) return;
  const day = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10); // Kampala day

  const { data: already } = await db().from("socia_follower_snapshots").select("account_id").eq("day", day).limit(1);
  if (already && already.length) return;

  const accounts = await allAccounts();
  if (!accounts.length) return;
  const rows = accounts.map((a) => ({
    account_id: a.id,
    client_id: a.clientId,
    platform: a.platform,
    day,
    followers: a.followers,
  }));
  const { error } = await db().from("socia_follower_snapshots").upsert(rows, { onConflict: "account_id,day" });
  if (error) fail("save follower snapshots", error);
}

/** The Socia background round (runs every few minutes with the social round):
 *  refresh due/posting posts, and snapshot followers once a day. */
export async function runSociaRound(): Promise<void> {
  if (!z.zernioReady()) return;
  await refreshOpenPosts();
  await snapshotFollowers();
}

// ---- Analytics ----

export interface AnalyticsPost {
  postId: string | null;
  text: string;
  picture: string | null;
  publishedAt: string | null;
  platforms: string[];
  links: { platform: string; url: string }[];
  impressions: number; reach: number; views: number; likes: number;
  comments: number; shares: number; saves: number; clicks: number;
}

export interface Analytics {
  pages: Account[];
  posts: AnalyticsPost[];
  totals: PostMetrics;
  followerHistory: { day: string; followers: number }[];
  historySince: string | null;
}

const m = (x: z.ZMetrics | undefined, k: keyof z.ZMetrics): number => x?.[k] ?? 0;

export async function analytics(clientId: string | undefined, days: number): Promise<Analytics> {
  // Which clients (and Zernio profiles) are in scope.
  let q = db().from("socia_clients").select("id, zernio_profile_id").not("zernio_profile_id", "is", null);
  if (clientId) q = q.eq("id", clientId);
  const { data: clients, error } = await q.returns<{ id: string; zernio_profile_id: string }[]>();
  if (error) fail("read clients", error);

  const pages = (await Promise.all(clients.map((c) => clientAccounts(c.id)))).flat();

  // Posts + numbers from Zernio; map each to our post id by zernio_post_id.
  const zPosts = (await Promise.all(clients.map((c) => z.postAnalytics(c.zernio_profile_id, days)))).flat();
  const { data: mine } = await db()
    .from("socia_posts")
    .select("id, zernio_post_id")
    .not("zernio_post_id", "is", null)
    .returns<{ id: string; zernio_post_id: string }[]>();
  const ourIdByZ = new Map((mine ?? []).map((r) => [r.zernio_post_id, r.id]));

  const totals = zeroMetrics();
  const posts: AnalyticsPost[] = zPosts.map((p) => {
    const a = p.analytics;
    const row: AnalyticsPost = {
      postId: (p.postId && ourIdByZ.get(p.postId)) ?? null,
      text: p.content ?? "",
      picture: p.thumbnailUrl ?? null,
      publishedAt: p.publishedAt ?? null,
      platforms: (p.platformAnalytics ?? []).map((x) => x.platform),
      links: (p.platformAnalytics ?? [])
        .filter((x) => x.platformPostUrl)
        .map((x) => ({ platform: x.platform, url: x.platformPostUrl! })),
      impressions: m(a, "impressions"), reach: m(a, "reach"), views: m(a, "views"), likes: m(a, "likes"),
      comments: m(a, "comments"), shares: m(a, "shares"), saves: m(a, "saves"), clicks: m(a, "clicks"),
    };
    for (const k of Object.keys(totals) as (keyof PostMetrics)[]) totals[k] += row[k];
    return row;
  });

  // Follower history: sum over the scoped pages, by day, from snapshots.
  const ids = clients.map((c) => c.id);
  let fq = db().from("socia_follower_snapshots").select("day, followers");
  fq = clientId
    ? fq.eq("client_id", clientId)
    : fq.in("client_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const { data: snaps } = await fq.order("day").returns<{ day: string; followers: number }[]>();
  const byDay = new Map<string, number>();
  for (const s of snaps ?? []) byDay.set(s.day, (byDay.get(s.day) ?? 0) + s.followers);
  const followerHistory = [...byDay.entries()].map(([day, followers]) => ({ day, followers }));

  return {
    pages,
    posts,
    totals,
    followerHistory,
    historySince: followerHistory[0]?.day ?? null,
  };
}
