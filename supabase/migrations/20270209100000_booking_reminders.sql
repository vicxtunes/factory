-- Reminders to the business before a confirmed booking (owner, 2026-12-03):
-- the day before and 2 hours before (packages/lib/bookings/core/reminders.ts).
-- Set when each goes, so it goes once.
alter table bookings
  add column reminded_day_before_at timestamptz,
  add column reminded_soon_at timestamptz;

-- The reminder round looks only at confirmed bookings not yet reminded "soon".
create index bookings_to_remind on bookings (starts_on) where status = 'confirmed' and reminded_soon_at is null;
