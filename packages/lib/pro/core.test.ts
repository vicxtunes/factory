import assert from "node:assert/strict";
import { test } from "node:test";

import { atLeast, cleanDomain, domainSchema, effectiveTier, isPro, onTrial, planTotal, shownTemplate, TIER_SPACE_GB } from "./core";

const now = new Date("2026-12-01T12:00:00Z");
const later = "2026-12-05T12:00:00Z";
const earlier = "2026-11-28T12:00:00Z";

test("Pro is on only while its end is in the future", () => {
  assert.equal(isPro({ until: later }, now), true);
  assert.equal(isPro({ until: earlier }, now), false);
  assert.equal(isPro({ until: null }, now), false);
});

test("a trial is Pro not yet extended past the trial's end", () => {
  assert.equal(onTrial({ until: later, trialUntil: later }, now), true);
  assert.equal(onTrial({ until: "2027-01-05T12:00:00Z", trialUntil: later }, now), false);
  assert.equal(onTrial({ until: earlier, trialUntil: earlier }, now), false);
});

test("atLeast ranks the tiers (pro ≥ basic ≥ free)", () => {
  assert.equal(atLeast("pro", "basic"), true);
  assert.equal(atLeast("basic", "basic"), true);
  assert.equal(atLeast("basic", "pro"), false);
  assert.equal(atLeast("free", "basic"), false);
});

test("effectiveTier: beta overrides to Pro; else the paid tier while live, Free once it ends", () => {
  // Beta is an early-access override: Pro regardless of the paid plan.
  assert.equal(effectiveTier({ plan: "free", until: null }, { beta: true }, now), "pro");
  assert.equal(effectiveTier({ plan: "basic", until: earlier }, { beta: true }, now), "pro");
  // The paid tier counts only while pro_until is in the future.
  assert.equal(effectiveTier({ plan: "basic", until: later }, { beta: false }, now), "basic");
  assert.equal(effectiveTier({ plan: "pro", until: later }, {}, now), "pro");
  assert.equal(effectiveTier({ plan: "pro", until: earlier }, {}, now), "free");
  assert.equal(effectiveTier({ plan: "basic", until: null }, {}, now), "free");
});

test("TIER_SPACE_GB mirrors the migration (2/10/50)", () => {
  assert.equal(TIER_SPACE_GB.free, 2);
  assert.equal(TIER_SPACE_GB.basic, 10);
  assert.equal(TIER_SPACE_GB.pro, 50);
});

test("planTotal: a month is the per-month rate; a year is 12 of it", () => {
  assert.equal(planTotal(40000, "monthly"), 40000);
  assert.equal(planTotal(30000, "annual"), 360000);
});

test("a Pro look shows only on Pro; otherwise the page falls back to Classic, the choice kept", () => {
  assert.equal(shownTemplate("pro", "showcase"), "showcase");
  assert.equal(shownTemplate("basic", "showcase"), "classic");
  assert.equal(shownTemplate("free", "showcase"), "classic");
  assert.equal(shownTemplate("free", "classic"), "classic");
});


test("an own domain is cleaned as typed, and Aming's own or nonsense is refused", () => {
  assert.equal(cleanDomain(" https://www.Salon-Photos.com/about "), "www.salon-photos.com");
  assert.equal(cleanDomain("salon.co.ug."), "salon.co.ug");
  assert.equal(cleanDomain("not a domain"), null);
  assert.equal(cleanDomain("-bad.com"), null);
  assert.equal(domainSchema.safeParse("shop.amingspace.com").success, false);
  assert.equal(domainSchema.safeParse("amingspace.com").success, false);
  assert.equal(domainSchema.parse("Salon.com"), "salon.com");
});
