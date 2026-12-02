// When the business is reminded of a confirmed booking (owner, 2026-12-03:
// "booking reminders and notification before the exact dates"). Pure.
//
// - The day before: 24 hours before it starts; an all-day booking at 09:00 the day before.
// - Soon: 2 hours before it starts; an all-day booking at 07:00 on the day.
// Never once it has started, and each one once. Booked too late for the day
// before, only "soon" goes.

import { startOfLocalDay } from "@repo/lib/accounting/core/period";

import type { Booking } from "./model";

export type BookingReminder = "day_before" | "soon";

const HOUR = 3_600_000;

/** The instant a local day and "hh:mm" fall on in a time zone. */
function at(date: string, time: string, timeZone: string): number {
  const [h, m] = time.split(":").map(Number);
  // Adding hours to the day's start is right except across a DST change, which East Africa doesn't have.
  return startOfLocalDay(date, timeZone).getTime() + h * HOUR + m * 60_000;
}

/** The reminder due for a confirmed booking now, if any. */
export function dueReminder(
  b: Pick<Booking, "date" | "startTime">,
  timeZone: string,
  now: Date,
  sent: { dayBefore: boolean; soon: boolean },
): BookingReminder | null {
  const day = at(b.date, "00:00", timeZone);
  const start = b.startTime ? at(b.date, b.startTime, timeZone) : null;
  // An all-day booking is still worth reminding of until midday.
  const tooLate = start ?? day + 12 * HOUR;
  const soonAt = start != null ? start - 2 * HOUR : day + 7 * HOUR;
  const dayBeforeAt = start != null ? start - 24 * HOUR : day - 15 * HOUR;
  const t = now.getTime();
  if (sent.soon || t >= tooLate) return null;
  if (t >= soonAt) return "soon";
  if (!sent.dayBefore && t >= dayBeforeAt) return "day_before";
  return null;
}
