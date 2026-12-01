import test from "node:test";
import assert from "node:assert/strict";
import { WIDGETS, makeEsphomeConfig } from "../src/scene.js";

test("exports positions, Home Assistant sources, and the optional background", () => {
  const widgets = WIDGETS.map((widget) => ({ ...widget, enabled: widget.key === "clock" || widget.key === "calendar" }));
  const calendar = widgets.find((widget) => widget.key === "calendar");
  Object.assign(calendar, { x: 90, y: 120, entity: "calendar.family", attribute: "message" });
  const yaml = makeEsphomeConfig(widgets, true, "America/Chicago");
  assert.match(yaml, /entity_id: calendar\.family\n    attribute: message/);
  assert.match(yaml, /it\.printf\(90, 120, id\(widget_font\)/);
  assert.match(yaml, /file: background\.png/);
  assert.match(yaml, /!secret wifi_password/);
  assert.match(yaml, /timezone: America\/Chicago/);
  assert.doesNotMatch(yaml, /value_prayer/);
});

test("rejects malformed or missing entity IDs, attributes, and coordinates", () => {
  const calendar = { ...WIDGETS[1], enabled: true, entity: "" };
  assert.throws(() => makeEsphomeConfig([calendar], false), /entity ID/);
  calendar.entity = "calendar.family\nwifi: bad";
  assert.throws(() => makeEsphomeConfig([calendar], false), /entity ID/);
  calendar.entity = "calendar.family";
  calendar.attribute = "bad: value";
  assert.throws(() => makeEsphomeConfig([calendar], false), /attribute names/);
  calendar.attribute = "";
  calendar.x = 240;
  assert.throws(() => makeEsphomeConfig([calendar], false), /coordinates/);
  assert.throws(() => makeEsphomeConfig([{ ...WIDGETS[0] }], false, "bad\nwifi: nope"), /time zone/);
});

test("allows a blank layout without unused sensors or assets", () => {
  const yaml = makeEsphomeConfig([], false);
  assert.doesNotMatch(yaml, /text_sensor:|font:|time:|image:/);
  assert.match(yaml, /it\.fill\(Color::BLACK\)/);
});
