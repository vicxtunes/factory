import "server-only";

// This app's StudioStore: studios are rows of `tenants` with an owner
// (supabase/migrations/20261003100000_studios.sql). Service-role client, so
// this file is the only place studio rows are read or written.

import { createAdminClient } from "@repo/lib/supabase/admin";

import type { Studio, StudioListing } from "../../core/model";
import type { StudioStore } from "../../ports";

interface Row {
  id: string;
  owner_client_id: string;
  name: string;
  phone: string | null;
  phone2?: string | null;
  email: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  currency: string;
  locale: string;
  time_zone: string;
  created_at: string;
  status: Studio["status"];
  logo_key: string | null;
  brand_color: string | null;
  tiktok_url?: string | null;
  instagram_url?: string | null;
  facebook_url?: string | null;
  linkedin_url?: string | null;
  show_on_aming: boolean;
}

const COLUMNS = "id, owner_client_id, name, phone, email, address, latitude, longitude, currency, locale, time_zone, created_at, status, logo_key, brand_color, show_on_aming"; // + tiktok_url, instagram_url, facebook_url, linkedin_url once 20270118100000 is on live; + phone2 once 20270214100000 is on live

const toStudio = (r: Row): Studio => ({
  id: r.id,
  ownerClientId: r.owner_client_id,
  name: r.name,
  phone: r.phone,
  phone2: r.phone2 ?? null,
  email: r.email,
  address: r.address,
  location: r.latitude != null && r.longitude != null ? { lat: r.latitude, lng: r.longitude } : null,
  currency: r.currency,
  locale: r.locale,
  timeZone: r.time_zone,
  createdAt: r.created_at,
  status: r.status,
  logoKey: r.logo_key,
  brandColor: r.brand_color,
  socials: { tiktok: r.tiktok_url ?? null, instagram: r.instagram_url ?? null, facebook: r.facebook_url ?? null, linkedin: r.linkedin_url ?? null },
  showOnAming: r.show_on_aming,
});

type ListingRow = Row & { owner: { name: string } | null };

const toListing = (r: ListingRow): StudioListing => ({ ...toStudio(r), ownerName: r.owner?.name ?? "" });

const UNIQUE_VIOLATION = "23505";

function fail(what: string, error: { message: string }): never {
  throw new Error(`studios: could not ${what}: ${error.message}`);
}

/** Studios only: the default tenant (Aming) has no owner and is never a studio. */
const studios = () => createAdminClient().from("tenants").select(COLUMNS).not("owner_client_id", "is", null);

export const supabaseStudioStore: StudioStore = {
  async findByOwner(clientId) {
    const { data, error } = await studios().eq("owner_client_id", clientId).maybeSingle<Row>();
    if (error) fail("load the business", error);
    return data ? toStudio(data) : null;
  },

  async create(owner) {
    const { data, error } = await createAdminClient()
      .from("tenants")
      .insert({ owner_client_id: owner.clientId, name: owner.name })
      .select(COLUMNS)
      .single<Row>();
    if (data) return toStudio(data);
    // Opened twice at once: the other request created it first. Asked afresh:
    // Next.js would otherwise hand back this render's earlier identical read
    // (no business yet), as it did on live on 2026-11-12. A signal opts out.
    if (error?.code === UNIQUE_VIOLATION) {
      const { data: existing, error: again } = await studios().eq("owner_client_id", owner.clientId).abortSignal(new AbortController().signal).maybeSingle<Row>();
      if (again) fail("load the business", again);
      if (existing) return toStudio(existing);
    }
    fail("create the business", error ?? { message: "no row returned" });
  },

  async updateProfile(id, profile) {
    const { data, error } = await createAdminClient()
      .from("tenants")
      // Named one by one: nothing else a caller passes (an owner, is_default) ever reaches tenants.
      .update({
        name: profile.name,
        phone: profile.phone,
        email: profile.email,
        address: profile.address,
        // Only when sent: Alexis saves the profile without it, and must not wipe it.
        ...(profile.phone2 !== undefined && { phone2: profile.phone2 }),
        latitude: profile.location?.lat ?? null,
        longitude: profile.location?.lng ?? null,
        // Only when sent: Alexis saves the profile without them.
        ...(profile.socials && {
          tiktok_url: profile.socials.tiktok,
          instagram_url: profile.socials.instagram,
          facebook_url: profile.socials.facebook,
          linkedin_url: profile.socials.linkedin,
        }),
      })
      .eq("id", id)
      .not("owner_client_id", "is", null)
      .select(COLUMNS)
      .single<Row>();
    if (error) fail("save the business", error);
    return toStudio(data);
  },

  async setBrandColor(id, color) {
    const { data, error } = await createAdminClient()
      .from("tenants")
      .update({ brand_color: color })
      .eq("id", id)
      .not("owner_client_id", "is", null)
      .select(COLUMNS)
      .single<Row>();
    if (error) fail("save the color", error);
    return toStudio(data);
  },

  async setShowOnAming(id, on) {
    const { data, error } = await createAdminClient()
      .from("tenants")
      .update({ show_on_aming: on })
      .eq("id", id)
      .not("owner_client_id", "is", null)
      .select(COLUMNS)
      .single<Row>();
    if (error) fail("save the setting", error);
    return toStudio(data);
  },

  async list() {
    const { data, error } = await createAdminClient()
      .from("tenants")
      .select(`${COLUMNS}, owner:clients (name)`)
      .not("owner_client_id", "is", null)
      .returns<ListingRow[]>();
    if (error) fail("list businesses", error);
    return data.map(toListing);
  },

  async get(id) {
    const { data, error } = await createAdminClient()
      .from("tenants")
      .select(`${COLUMNS}, owner:clients (name)`)
      .eq("id", id)
      .not("owner_client_id", "is", null)
      .maybeSingle<ListingRow>();
    if (error) fail("load the business", error);
    return data ? toListing(data) : null;
  },
};
