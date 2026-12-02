-- How many bookings a business takes in a day (owner, 2026-12-03: "some studios
-- are able to handle more than one booking a day due to their large teams").
-- Clients booking online see a day as taken once it has this many confirmed
-- bookings. Set on the Bookings calendar. 1 = how it worked before.
alter table tenants add column bookings_per_day smallint not null default 1
  check (bookings_per_day between 1 and 50);
