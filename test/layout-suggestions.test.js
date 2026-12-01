import test from "node:test";
import assert from "node:assert/strict";
import { applyLayoutSuggestion } from "../src/layout-suggestions.js";

const settings = {
  version: 1, clock: { enabled: true, format24: true, x: 16, y: 16 },
  tilt: { enabled: true, invert: false, threshold: 4000 },
  utcOffsetMinutes: 0, background: null,
  timer: { enabled: true, target: 1800000000, x: 16, y: 80 }
};
const suggestion = {
  clock: { x: 20, y: 40, format24: false, showSeconds: true, showAmPm: true },
  timer: { x: 30, y: 120 }
};

test("applies a layout suggestion without changing media or countdown target", () => {
  const result = applyLayoutSuggestion(settings, suggestion);
  assert.deepEqual(result.clock, { enabled: true, ...suggestion.clock });
  assert.deepEqual(result.timer, { ...settings.timer, ...suggestion.timer });
  assert.deepEqual(result.tilt, settings.tilt);
  assert.equal(result.background, null);
  assert.equal(applyLayoutSuggestion(settings, { ...suggestion, effect: "stars" }).background, null);
});

test("rejects unexpected fields, wrong types and out-of-bounds positions", () => {
  assert.throws(() => applyLayoutSuggestion(settings, { ...suggestion, wifi: {} }), /fields/);
  assert.throws(() => applyLayoutSuggestion(settings, { ...suggestion, effect: "external-url" }), /fields/);
  assert.throws(() => applyLayoutSuggestion(settings, { ...suggestion, timer: { ...suggestion.timer, target: 1 } }), /fields/);
  assert.throws(() => applyLayoutSuggestion(settings, { ...suggestion, clock: { ...suggestion.clock, showSeconds: "true" } }), /Invalid settings/);
  assert.throws(() => applyLayoutSuggestion(settings, { ...suggestion, clock: { ...suggestion.clock, x: 43 } }), /Invalid settings/);
});
