-- The button on the ad on Facebook / Instagram (owner, 2026-12-01: "they show Learn more, for us we
-- want Book now or talk to us"): chosen in New ad, kept on the ad because an ad paid by mobile money
-- goes to Meta later. Older ads were Learn more; they keep the default only as a record.
alter table studio_ads add column if not exists button text not null default 'BOOK_NOW'
  check (button in ('BOOK_NOW', 'CHAT_WITH_US'));
