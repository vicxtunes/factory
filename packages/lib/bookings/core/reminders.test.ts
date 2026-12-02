import assert from "node:assert/strict";
import { test } from "node:test";

import { dueReminder } from "./reminders";

const TZ = "Africa/Kampala"; // UTC+3
const none = { dayBefore: false, soon: false };
const at = (iso: string) => new Date(iso);
const shoot = { date: "2026-12-10", startTime: "14:00" }; // 11:00 UTC

test("a timed booking: the day before 24 hours ahead, then soon 2 hours ahead", () => {
  assert.equal(dueReminder(shoot, TZ, at("2026-12-09T10:59:00Z"), none), null);
  assert.equal(dueReminder(shoot, TZ, at("2026-12-09T11:00:00Z"), none), "day_before");
  assert.equal(dueReminder(shoot, TZ, at("2026-12-10T08:00:00Z"), { dayBefore: true, soon: false }), null);
  assert.equal(dueReminder(shoot, TZ, at("2026-12-10T09:00:00Z"), { dayBefore: true, soon: false }), "soon");
});

test("each goes once, and nothing once it has started", () => {
  assert.equal(dueReminder(shoot, TZ, at("2026-12-09T12:00:00Z"), { dayBefore: true, soon: false }), null);
  assert.equal(dueReminder(shoot, TZ, at("2026-12-10T10:00:00Z"), { dayBefore: true, soon: true }), null);
  assert.equal(dueReminder(shoot, TZ, at("2026-12-10T11:00:00Z"), none), null);
});

test("booked late: only soon goes", () => {
  assert.equal(dueReminder(shoot, TZ, at("2026-12-10T09:30:00Z"), none), "soon");
});

test("an all-day booking: 09:00 the day before, 07:00 on the day, not after midday", () => {
  const allDay = { date: "2026-12-10", startTime: null };
  assert.equal(dueReminder(allDay, TZ, at("2026-12-09T05:59:00Z"), none), null);
  assert.equal(dueReminder(allDay, TZ, at("2026-12-09T06:00:00Z"), none), "day_before");
  assert.equal(dueReminder(allDay, TZ, at("2026-12-10T04:00:00Z"), { dayBefore: true, soon: false }), "soon");
  assert.equal(dueReminder(allDay, TZ, at("2026-12-10T09:00:00Z"), { dayBefore: true, soon: false }), null);
});
