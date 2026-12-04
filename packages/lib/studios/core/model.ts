// The studios module's records. Pure; safe on client and server.
//
// A studio is a tenant (packages/lib/tenancy) owned by one Aming client: the
// client's own photography business inside the system.

import type { StudioStatus } from "@repo/lib/studio-access/core";
import type { TenantScope } from "@repo/lib/tenancy/types";

/** A point on the map. */
export interface MapPoint {
  lat: number;
  lng: number;
}

/** What the studio shows on its documents and to its customers. */
export interface StudioProfile {
  name: string;
  phone: string | null;
  /** A second contact number, shown beside the first on flyers. */
  phone2: string | null;
  email: string | null;
  address: string | null;
  /** Its pin on the map: where directions lead. */
  location: MapPoint | null;
}

/** Its social pages, as links; null where it has none. */
export interface StudioSocials {
  tiktok: string | null;
  instagram: string | null;
  facebook: string | null;
  linkedin: string | null;
}

/** The profile as the owner saves it: socials and phone2 only when the form sends them. */
export type StudioProfileInput = Omit<StudioProfile, "phone2"> & { phone2?: string | null; socials?: StudioSocials };

export interface Studio extends StudioProfile {
  socials: StudioSocials;
  /** The studio's tenant id: every studio record carries it. */
  id: string;
  ownerClientId: string;
  /** How the studio's money and dates are shown (see TenantScope). */
  currency: string;
  locale: string;
  timeZone: string;
  createdAt: string;
  /** Where it is in onboarding and review (packages/lib/studio-access). Only an active studio works. */
  status: StudioStatus;
  logoKey: string | null;
  /** Its public pages' color (core/brand.ts), already readable; null until chosen. */
  brandColor: string | null;
  /** Its public albums and services show in the feed on Aming's front page (it opts in). */
  showOnAming: boolean;
  /** When the studio password was set: a device's unlock must carry the same. */
}

/** The scope every studio-owned record is read and written in. */
export function studioScope(studio: Studio): TenantScope {
  return { tenantId: studio.id, currency: studio.currency, locale: studio.locale, timeZone: studio.timeZone };
}

/** A studio as the boss sees it in the list of all studios. */
export interface StudioListing extends Studio {
  ownerName: string;
}

/** What a business did in the system over a stretch of time (the Businesses page's analysis). */
export interface StudioActivity {
  customers: number;
  bookings: number;
  invoices: number;
}

/** The client opening their studio, from their session. */
export interface StudioOwner {
  clientId: string;
  /** The new studio's starting name, until the owner changes it. */
  name: string;
}
