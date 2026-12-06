import Link from "next/link";

import { Suspense } from "react";

import { BookingsList } from "@repo/ui/bookings/BookingBits";
import { buttonClass } from "@repo/ui/Button";
import { BookingsCalendar } from "@repo/ui/bookings/BookingsCalendar";
import { BookingsPerDay } from "@repo/ui/bookings/BookingsPerDay";
import { SectionLabel } from "@repo/ui/SectionLabel";
import { Skeleton } from "@repo/ui/Skeleton";
import { Loading } from "@repo/ui/skeletons/Loading";
import { localDate } from "@repo/lib/accounting/core/period";
import { calendarViewSchema, viewRange, type CalendarView } from "@repo/lib/bookings/core";
import { bookings } from "@repo/lib/bookings/server";
import { requireStudio } from "@repo/lib/studios/server";

import { tierGate } from "../../_workspace/gate";
import { canUse } from "@repo/lib/team/core";
import type { TenantScope } from "@repo/lib/tenancy/types";

import { NewBookingSheet } from "./sheets";

export const metadata = { title: "Bookings · My Business" };

export default async function StudioBookingsPage({ searchParams }: { searchParams: Promise<{ view?: string; date?: string; new?: string; quotation?: string; client?: string }> }) {
  const { scope, access } = await requireStudio("bookings");
  const wall = await tierGate(scope.tenantId, "basic");
  if (wall) return wall;
  const canEdit = canUse(access, "bookings", "manage");
  const params = await searchParams;
  const today = localDate(new Date(), scope.timeZone);
  const view = calendarViewSchema.catch("month").parse(params.view);
  const perDay = await bookings.perDay(scope);
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? "") && !Number.isNaN(Date.parse(params.date!)) ? params.date! : today;

  return (
    <>
      {canEdit ? (
        <div className="flex items-center justify-end gap-2">
          <BookingsPerDay perDay={perDay} />
          <Link href={`/studio/bookings?view=${view}&date=${anchor}&new`} scroll={false} className={buttonClass()}>
            New booking
          </Link>
        </div>
      ) : null}
      {/* Shown only when there are some, so nothing stands in for it while it loads. */}
      <Suspense fallback={null}>
        <Requests scope={scope} />
      </Suspense>
      <Loading skeleton={<Skeleton className="h-[32rem] w-full rounded-2xl" />}>
        <Calendar scope={scope} view={view} anchor={anchor} today={today} canAdd={canEdit} perDay={perDay} />
      </Loading>
      {canEdit && params.new !== undefined ? (
        <NewBookingSheet scope={scope} closeHref={`/studio/bookings?view=${view}&date=${anchor}`} date={params.date} quotation={params.quotation} client={params.client} />
      ) : null}
    </>
  );
}

async function Calendar({ scope, view, anchor, today, canAdd, perDay }: { scope: TenantScope; view: CalendarView; anchor: string; today: string; canAdd: boolean; perDay: number }) {
  const { from, to } = viewRange(view, anchor);
  const list = await bookings.between(scope, from, to);
  return <BookingsCalendar view={view} anchor={anchor} today={today} bookings={list} scope={scope} basePath="/studio/bookings" canAdd={canAdd} perDay={perDay} />;
}

// Clients who booked online: first thing here until the studio answers.
async function Requests({ scope }: { scope: TenantScope }) {
  const requests = await bookings.requests(scope);
  if (!requests.length) return null;
  return (
    <section>
      <SectionLabel>Booking requests ({requests.length})</SectionLabel>
      <BookingsList bookings={requests} scope={scope} basePath="/studio/bookings" empty="" />
    </section>
  );
}
