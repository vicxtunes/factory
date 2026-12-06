// Socia (owner, 2026-12-05): Aming's internal team app for running the social
// media of organisations and people Aming onboards. Pure types, schemas and
// row→domain mappers; safe on client and server. The database side is
// ./server.ts and supabase/migrations/20270214100000_socia.sql. Posting reuses
// the Zernio integration in packages/lib/social. Contract: the Socia repo's
// docs/API_HANDOFF.md.

import { z } from "zod";

import { AppError } from "@repo/lib/kernel/core";
import { platformOf, platformSchema, problemFor, type PostMedia as SocialMedia, type PostMusic, type MusicTrack } from "@repo/lib/social/core";

/** A plain, caller-facing problem (bad input, platform limit). → HTTP 400. */
export class SociaError extends AppError {}

/** A rejected request: no/invalid token (401) or wrong role/suspended (403). */
export class SociaAuthError extends AppError {
  constructor(message: string, readonly status: 401 | 403) {
    super(message);
  }
}

// ---- Clients ----

export type ClientKind = "organisation" | "person";
export type ClientStatus = "onboarding" | "active" | "paused";

export interface SociaClient {
  id: string;
  name: string;
  kind: ClientKind;
  status: ClientStatus;
  category: string;
  contactName: string;
  phone: string;
  email: string;
  location: string;
  notes: string;
  brandColor: string;
  createdAt: string;
}

export const CLIENT_COLUMNS =
  "id, name, kind, status, category, contact_name, phone, email, location, notes, brand_color, created_at";

interface ClientRow {
  id: string;
  name: string;
  kind: ClientKind;
  status: ClientStatus;
  category: string;
  contact_name: string;
  phone: string;
  email: string;
  location: string;
  notes: string;
  brand_color: string;
  created_at: string;
}

export const clientOf = (r: ClientRow): SociaClient => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  status: r.status,
  category: r.category,
  contactName: r.contact_name,
  phone: r.phone,
  email: r.email,
  location: r.location,
  notes: r.notes,
  brandColor: r.brand_color,
  createdAt: r.created_at,
});

export const clientInputSchema = z.object({
  name: z.string().trim().min(2, "Give the client a name.").max(120),
  kind: z.enum(["organisation", "person"]),
  status: z.enum(["onboarding", "active", "paused"]).default("onboarding"),
  category: z.string().trim().max(60).default(""),
  contactName: z.string().trim().max(120).default(""),
  phone: z.string().trim().max(40).default(""),
  email: z.string().trim().max(200).default(""),
  location: z.string().trim().max(120).default(""),
  notes: z.string().trim().max(4000).default(""),
  brandColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Use a hex colour like #0059FC.")
    .default("#0059FC"),
});
export type ClientInput = z.infer<typeof clientInputSchema>;

/** For PATCH: every field optional, but at least one present. */
export const clientPatchSchema = clientInputSchema.partial().refine(
  (v) => Object.keys(v).length > 0,
  { message: "Nothing to update." },
);

/** The DB columns for a client input (snake_case), for insert/update. */
export const clientColumns = (i: Partial<ClientInput>) => ({
  ...(i.name !== undefined && { name: i.name }),
  ...(i.kind !== undefined && { kind: i.kind }),
  ...(i.status !== undefined && { status: i.status }),
  ...(i.category !== undefined && { category: i.category }),
  ...(i.contactName !== undefined && { contact_name: i.contactName }),
  ...(i.phone !== undefined && { phone: i.phone }),
  ...(i.email !== undefined && { email: i.email }),
  ...(i.location !== undefined && { location: i.location }),
  ...(i.notes !== undefined && { notes: i.notes }),
  ...(i.brandColor !== undefined && { brand_color: i.brandColor }),
});

// ---- Pages (Zernio accounts) ----

export interface Account {
  id: string;
  clientId: string;
  platform: string;
  handle: string;
  displayName: string;
  followers: number;
  profilePicture: string | null;
  profileUrl: string | null;
  needsReconnect: boolean;
  connectedAt: string | null;
}

// ---- Posts ----

export type PostMediaType = "image" | "video";
export interface PostMedia {
  url: string;
  type: PostMediaType;
  name: string;
}

export type PostStatus = "draft" | "scheduled" | "posting" | "posted" | "partial" | "failed";

export interface PostResult {
  accountId: string;
  platform: string;
  status: string;
  url: string | null;
  error: string | null;
}

export interface PostMetrics {
  impressions: number;
  reach: number;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  clicks: number;
}

export const zeroMetrics = (): PostMetrics => ({
  impressions: 0, reach: 0, views: 0, likes: 0, comments: 0, shares: 0, saves: 0, clicks: 0,
});

export interface SociaPost {
  id: string;
  clientId: string;
  caption: string;
  accountIds: string[];
  media: PostMedia[];
  /** The post's sound on TikTok pages (null = none). */
  music: PostMusic | null;
  status: PostStatus;
  scheduledAt: string | null;
  postedAt: string | null;
  createdAt: string;
  createdBy: string;
  error: string | null;
  results: PostResult[];
  /** Zeroed on the list; real numbers come from the analytics endpoint. */
  metrics: PostMetrics;
}

export const POST_COLUMNS =
  "id, client_id, caption, media, accounts, music, status, scheduled_at, posted_at, created_by_name, error, results, created_at";

interface PostRow {
  id: string;
  client_id: string;
  caption: string;
  media: PostMedia[];
  accounts: { accountId: string; platform: string; name: string }[];
  music: PostMusic | null;
  status: PostStatus;
  scheduled_at: string | null;
  posted_at: string | null;
  created_by_name: string;
  error: string | null;
  results: PostResult[];
  created_at: string;
}

export const postOf = (r: PostRow): SociaPost => ({
  id: r.id,
  clientId: r.client_id,
  caption: r.caption,
  accountIds: (r.accounts ?? []).map((a) => a.accountId),
  media: r.media ?? [],
  music: r.music ?? null,
  status: r.status,
  scheduledAt: r.scheduled_at,
  postedAt: r.posted_at,
  createdAt: r.created_at,
  createdBy: r.created_by_name,
  error: r.error,
  results: r.results ?? [],
  metrics: zeroMetrics(),
});

export const postInputSchema = z
  .object({
    clientId: z.string().uuid(),
    caption: z.string().trim().max(5000).default(""),
    accountIds: z.array(z.string().min(1)).max(50).default([]),
    media: z
      .array(
        z.object({
          url: z.string().url(),
          type: z.enum(["image", "video"]),
          name: z.string().max(300).default(""),
        }),
      )
      .max(10)
      .default([]),
    when: z.enum(["now", "schedule", "draft"]),
    scheduledAt: z.string().datetime({ offset: true }).nullable().default(null),
    // TikTok sound for the post (applied to TikTok targets only).
    music: z
      .union([
        z.object({ kind: z.literal("auto") }),
        z.object({ kind: z.literal("app") }),
        z.object({
          kind: z.literal("track"),
          id: z.string().min(1),
          name: z.string().default(""),
          artist: z.string().default(""),
          cover: z.string().nullable().default(null),
        }),
      ])
      .nullable()
      .default(null),
  })
  .refine((v) => v.when !== "schedule" || !!v.scheduledAt, {
    message: "Pick a time to schedule the post.",
    path: ["scheduledAt"],
  })
  // A draft can be a work in progress (no pages yet); anything that posts needs one.
  .refine((v) => v.when === "draft" || v.accountIds.length >= 1, {
    message: "Pick at least one page to post to.",
    path: ["accountIds"],
  });
export type PostInput = z.infer<typeof postInputSchema>;

/**
 * What's wrong with posting this caption + media to the given platforms, or
 * null. Reuses the social engine's per-platform rules (caption limits, which
 * platforms need media/video).
 */
export function postProblem(platforms: string[], caption: string, media: PostMedia[]): string | null {
  const asSocial: SocialMedia[] = media.map((m) => ({ url: m.url, type: m.type }));
  for (const platform of new Set(platforms)) {
    const problem = problemFor(platform, caption, asSocial);
    if (problem) return problem;
  }
  return null;
}

export { platformOf, platformSchema };
export type { PostMusic, MusicTrack };
