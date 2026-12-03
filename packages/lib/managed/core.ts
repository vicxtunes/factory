// Managed ads & leads (owner, 2026-12-04): a business hands running its ads and
// answering its leads to the Aming team with one tap. Free; the business's
// value is the clients its converted leads become. Pure; safe on client and
// server. The database side is on tenants (managed_at, managed_by) and
// business_leads (handback_at): supabase/migrations/20270210100000_managed_ads_leads.sql.

import { AppError } from "@repo/lib/kernel/core";

export class ManagedError extends AppError {}

/** A business the Aming team manages, as the factory console lists them. */
export interface ManagedBusiness {
  tenantId: string;
  name: string;
  /** When the owner handed it over. */
  since: string;
  /** Leads still open (not marked lost). */
  openLeads: number;
  /** Open leads whose last message is the client's, not yet answered. */
  waiting: number;
  /** Ads live now (running, in review, starting or paused). */
  liveAds: number;
}
