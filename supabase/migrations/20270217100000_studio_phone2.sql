-- A business's second contact number (owner, 2026-12-04: the pro flyer templates
-- show two numbers, like "0555 531 362 / 0503 916 325"). Kept beside the existing
-- phone on the business profile so both prefill on a flyer. Optional, like phone.
alter table tenants add column phone2 text check (char_length(phone2) <= 40);
