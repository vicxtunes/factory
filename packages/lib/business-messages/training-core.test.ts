import assert from "node:assert/strict";
import { test } from "node:test";

import { SURVEY, completeness, knowledgeText } from "./training-core";

test("completeness scores answered survey items", () => {
  assert.deepEqual(completeness({}).score, 0);
  const all = Object.fromEntries(SURVEY.map((q) => [q.id, true]));
  const full = completeness(all);
  assert.equal(full.score, 100);
  assert.equal(full.missing.length, 0);
  const partial = completeness({ [SURVEY[0].id]: true });
  assert.equal(partial.done, 1);
  assert.ok(partial.score > 0 && partial.score < 100);
  assert.ok(partial.missing.some((q) => q.id === SURVEY[1].id));
});

test("knowledgeText is empty for no entries and lists Q — A otherwise", () => {
  assert.equal(knowledgeText([]), "");
  const text = knowledgeText([{ question: "Do you have a studio?", answer: "Yes, on Buganda Road." }]);
  assert.ok(text.includes("Do you have a studio? — Yes, on Buganda Road."));
  assert.ok(text.includes("the team will reply"));
});
