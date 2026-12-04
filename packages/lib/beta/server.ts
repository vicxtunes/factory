import "server-only";

// Beta cohort (supabase/migrations/20270212100000_beta_features.sql): tenants.beta.
// Aming toggles it per business in the studio admin (./actions.ts); Messages and
// Social check it while those features are beta-only, before public release.

import { createAdminClient } from "@repo/lib/supabase/admin";

const db = () => createAdminClient();

/** Whether this business is in the beta cohort (new features before public release). */
export async function isBeta(tenantId: string): Promise<boolean> {
  const { data } = await db().from("tenants").select("beta").eq("id", tenantId).maybeSingle<{ beta: boolean }>();
  return data?.beta === true;
}

/** The tenant ids currently in the beta — for the beta page to mark its list. */
export async function betaIds(): Promise<Set<string>> {
  const { data } = await db().from("tenants").select("id").eq("beta", true).returns<{ id: string }[]>();
  return new Set((data ?? []).map((r) => r.id));
}

/** Aming adds a business to the beta, or takes it out. */
export async function setBeta(tenantId: string, on: boolean): Promise<void> {
  const { error } = await db().from("tenants").update({ beta: on }).eq("id", tenantId);
  if (error) throw new Error(`Could not set beta: ${error.message}`);
}
