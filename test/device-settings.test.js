import test from "node:test";
import assert from "node:assert/strict";
import { SPIFFS } from "partitions-tool-esp";
import { clockLayout, makeDeviceSpiffs, validateSettings } from "../src/device-settings.js";

const settings = {
  version: 1, clock: { enabled: true, format24: false, x: 30, y: 40 },
  tilt: { enabled: true, invert: true, threshold: 5000 },
  utcOffsetMinutes: -360, background: "data:image/png;base64,AAAA"
};

test("packs the settings and 240×240 RGB565 image for the device", () => {
  const rgba = new Uint8ClampedArray(240 * 240 * 4);
  rgba.set([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]);
  const image = makeDeviceSpiffs(settings, rgba, { ssid: "network", password: "password" });
  const parsed = SPIFFS.parse(image, { pageSize: 256, objNameLen: 32, metaLen: 4 });
  assert.equal(parsed.warnings.length, 0);
  const pixels = parsed.files.find((file) => file.path === "/background.rgb").content;
  assert.deepEqual([...pixels.slice(0, 6)], [0xf8, 0, 0x07, 0xe0, 0, 0x1f]);
  assert.equal(pixels.length, 240 * 240 * 2);
  const config = JSON.parse(new TextDecoder().decode(parsed.files.find((file) => file.path === "/settings.json").content));
  assert.equal(config.clock.x, 30);
  assert.equal(config.tilt.threshold, 5000);
  assert.equal(config.wifi.ssid, "network");
  assert.equal(config.background, undefined);
});

test("rejects invalid imports and keeps Wi-Fi out of exported settings", () => {
  assert.deepEqual(validateSettings({ ...settings, wifi: { password: "private" } }), {
    ...settings, clock: { ...settings.clock, showSeconds: false, showAmPm: false }
  });
  assert.throws(() => validateSettings({ ...settings, version: 2 }), /Invalid settings/);
  assert.throws(() => validateSettings({ ...settings, clock: { ...settings.clock, x: 121 } }), /Invalid settings/);
  assert.throws(() => validateSettings({ ...settings, background: "https://example.com/image.png" }), /Invalid settings/);
  assert.throws(() => makeDeviceSpiffs(settings, null, { ssid: "", password: "" }), /decoded/);
  assert.throws(() => makeDeviceSpiffs({ ...settings, background: null }, null, { ssid: "test", password: "short" }), /Wi-Fi/);
});

test("supports seconds and AM/PM while keeping the clock within the display", () => {
  const clock = { ...settings.clock, showSeconds: true, showAmPm: true };
  assert.deepEqual(clockLayout(clock), { size: 3, maxX: 42 });
  assert.deepEqual(validateSettings({ ...settings, clock }).clock, clock);
  assert.throws(() => validateSettings({ ...settings, clock: { ...clock, x: 43 } }), /Invalid settings/);
  assert.throws(() => validateSettings({ ...settings, clock: { ...clock, showSeconds: null } }), /Invalid settings/);
  const image = makeDeviceSpiffs({ ...settings, clock, background: null }, null, { ssid: "", password: "" });
  const parsed = SPIFFS.parse(image, { pageSize: 256, objNameLen: 32, metaLen: 4 });
  const config = JSON.parse(new TextDecoder().decode(parsed.files.find(file => file.path === "/settings.json").content));
  assert.deepEqual(config.clock, clock);
  assert.deepEqual(clockLayout({ ...clock, format24: true }), { size: 4, maxX: 48 });
});
