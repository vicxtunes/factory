import "server-only";

// Reminders to the business before its confirmed bookings (owner, 2026-12-03:
// "booking reminders and notification before the exact dates"; clients aren't
// reminded for now, the team contacts them). The owner and the team with
// Bookings get an app notification and an email the day before and 2 hours
// before (core/reminders.ts). Run every couple of minutes on the server
// (apps/client/instrumentation-node.ts); each reminder is claimed in the
// database before it goes, so it goes once.

import { localDate } from "@repo/lib/accounting/core/period";
import { alertTeam } from "@repo/lib/business-messages/alerts";
import { studios } from "@repo/lib/studios/server";
import type { Studio } from "@repo/lib/studios/core";
import { createAdminClient } from "@repo/lib/supabase/admin";
import { formatDay } from "@repo/lib/tenancy/format";

import { dueReminder, type BookingReminder } from "./core";

interface Row {
  id: string;
  tenant_id: string;
  title: string;
  starts_on: string;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  reminded_day_before_at: string | null;
  customer: { name: string } | null;
}

const COLUMN: Record<BookingReminder, string> = { day_before: "reminded_day_before_at", soon: "reminded_soon_at" };

export async function sendBookingReminders(now = new Date()): Promise<void> {
  // Every time zone's "tomorrow" falls within two days of UTC's today.
  const today = localDate(now, "UTC");
  const { data, error } = await createAdminClient()
    .from("bookings")
    .select("id, tenant_id, title, starts_on, start_time, end_time, location, reminded_day_before_at, customer:customers!bookings_tenant_id_customer_id_fkey (name)")
    .eq("status", "confirmed")
    .is("reminded_soon_at", null)
    .gte("starts_on", today)
    .lte("starts_on", localDate(new Date(now.getTime() + 2 * 86_400_000), "UTC"))
    .returns<Row[]>();
  if (error) throw new Error(`booking reminders: could not list bookings: ${error.message}`);

  const studioOf = new Map<string, Promise<Studio | null>>();
  for (const r of data) {
    if (!studioOf.has(r.tenant_id)) studioOf.set(r.tenant_id, studios.get(r.tenant_id));
    const studio = await studioOf.get(r.tenant_id)!;
    if (!studio || studio.status !== "active") continue;

    const startTime = r.start_time?.slice(0, 5) ?? null;
    const due = dueReminder({ date: r.starts_on, startTime }, studio.timeZone, now, { dayBefore: !!r.reminded_day_before_at, soon: false });
    if (!due) continue;

    // Claimed first: a second server, or the next round, finds it taken.
    const { data: claimed, error: claimError } = await createAdminClient()
      .from("bookings")
      .update({ [COLUMN[due]]: now.toISOString() })
      .eq("id", r.id)
      .is(COLUMN[due], null)
      .select("id");
    if (claimError) {
      console.error("booking reminders: could not claim", r.id, claimError.message);
      continue;
    }
    if (claimed.length === 0) continue;

    const when = startTime ? `${startTime}–${r.end_time?.slice(0, 5) ?? ""}` : "All day";
    const lead = due === "day_before" ? "Tomorrow" : startTime ? `Today at ${startTime}` : "Today";
    const day = formatDay({ locale: studio.locale, timeZone: studio.timeZone }, r.starts_on);
    await alertTeam(
      studio,
      {
        title: `${lead}: ${r.title}`,
        body: [r.customer?.name, `${day} · ${when}`, r.location].filter(Boolean).join("\n"),
        url: `/studio/bookings/${r.id}`,
        button: "Open booking",
      },
      "bookings",
    );
  }
}
