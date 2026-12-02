"use client";

import { Minus, Plus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@repo/ui/Button";
import { Popover } from "@repo/ui/Popover";
import { setBookingsPerDay } from "@repo/lib/bookings/actions";
import { MAX_BOOKINGS_PER_DAY } from "@repo/lib/bookings/core";

/** How many bookings the business takes in a day, on the calendar: a day with that many confirmed is full for clients booking online. */
export function BookingsPerDay({ perDay }: { perDay: number }) {
  const router = useRouter();
  const [count, setCount] = useState(perDay);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save(close: () => void) {
    setError(null);
    start(async () => {
      const res = await setBookingsPerDay(count);
      if (!res.ok) return setError(res.error);
      close();
      router.refresh();
    });
  }

  return (
    <Popover
      align="right"
      narrow
      ariaLabel="Bookings a day"
      label={
        <>
          <Users className="h-4 w-4 text-muted" aria-hidden />
          <span className="tnum">{perDay}</span> a day
        </>
      }
    >
      {(close) => (
        <div className="space-y-3">
          <p className="text-sm font-semibold">Bookings a day</p>
          <div className="flex items-center justify-between gap-2">
            <Button type="button" variant="secondary" aria-label="Fewer" onClick={() => setCount((n) => Math.max(1, n - 1))} disabled={count <= 1 || pending}>
              <Minus className="h-4 w-4" aria-hidden />
            </Button>
            <span className="text-2xl font-semibold tnum" aria-live="polite">
              {count}
            </span>
            <Button type="button" variant="secondary" aria-label="More" onClick={() => setCount((n) => Math.min(MAX_BOOKINGS_PER_DAY, n + 1))} disabled={count >= MAX_BOOKINGS_PER_DAY || pending}>
              <Plus className="h-4 w-4" aria-hidden />
            </Button>
          </div>
          <p className="text-xs text-muted">Clients can&apos;t book a full day online.</p>
          {error ? <p className="text-sm text-error-600 dark:text-error-400">{error}</p> : null}
          <Button type="button" className="w-full" onClick={() => save(close)} loading={pending} disabled={count === perDay}>
            Save
          </Button>
        </div>
      )}
    </Popover>
  );
}
