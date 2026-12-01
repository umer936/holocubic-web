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
  assert.equal(config.layers, undefined);
});

test("rejects invalid imports and keeps Wi-Fi out of exported settings", () => {
  assert.deepEqual(validateSettings({ ...settings, wifi: { password: "private" } }), {
    ...settings, clock: { ...settings.clock, showSeconds: false, showAmPm: false }, layers: [], animation: [], tiltBackground: null, frameRate: 2,
    timer: { enabled: false, target: 0, x: 16, y: 80 },
    homeAssistant: { enabled: false, entity: "", attribute: "", x: 16, y: 180 }
  });
  assert.throws(() => validateSettings({ ...settings, version: 2 }), /Invalid settings/);
  assert.throws(() => validateSettings({ ...settings, clock: { ...settings.clock, x: 121 } }), /Invalid settings/);
  assert.throws(() => validateSettings({ ...settings, background: "https://example.com/image.png" }), /Invalid settings/);
  assert.throws(() => makeDeviceSpiffs(settings, null, { ssid: "", password: "" }), /decoded/);
  assert.throws(() => makeDeviceSpiffs({ ...settings, background: null }, null, { ssid: "test", password: "short" }), /Wi-Fi/);
});

test("packs an optional tilt scene alongside six animation frames", () => {
  const input = { ...settings, tiltBackground: settings.background, animation: Array(5).fill(settings.background), frameRate: 3 };
  const frames = Array.from({ length: 6 }, () => new Uint8ClampedArray(240 * 240 * 4));
  const tilt = new Uint8ClampedArray(240 * 240 * 4);
  tilt.set([0, 0, 255, 255]);
  const image = makeDeviceSpiffs(input, frames, { ssid: "", password: "" }, tilt);
  const parsed = SPIFFS.parse(image, { pageSize: 256, objNameLen: 32, metaLen: 4 });
  assert.equal(parsed.warnings.length, 0);
  assert.deepEqual([...parsed.files.find(file => file.path === "/tilt.rgb").content.slice(0, 2)], [0, 0x1f]);
  const config = JSON.parse(new TextDecoder().decode(parsed.files.find(file => file.path === "/settings.json").content));
  assert.equal(config.tiltImage, true);
  assert.equal(config.frameCount, 6);
  assert.equal(config.frameRate, 3);
  assert.equal(config.tiltBackground, undefined);
  assert.throws(() => makeDeviceSpiffs(input, frames, { ssid: "", password: "" }), /decoded/);
  assert.throws(() => validateSettings({ ...input, tiltBackground: "https://example.com/image.png" }), /Invalid settings/);
  assert.throws(() => validateSettings({ ...input, frameRate: 4 }), /Invalid settings/);
});

test("stores a flattened image and countdown without embedding editor images", () => {
  const layer = { image: settings.background, x: 10, y: 20, width: 40, height: 50 };
  const timer = { enabled: true, target: 1800000000, x: 42, y: 100 };
  const input = { ...settings, background: null, layers: [layer], timer };
  const image = makeDeviceSpiffs(input, new Uint8ClampedArray(240 * 240 * 4), { ssid: "", password: "" });
  const parsed = SPIFFS.parse(image, { pageSize: 256, objNameLen: 32, metaLen: 4 });
  assert.ok(parsed.files.some(file => file.path === "/background.rgb"));
  const config = JSON.parse(new TextDecoder().decode(parsed.files.find(file => file.path === "/settings.json").content));
  assert.deepEqual(config.timer, timer);
  assert.equal(config.layers, undefined);
  assert.throws(() => validateSettings({ ...input, layers: [{ ...layer, x: 201 }] }), /Invalid settings/);
  assert.throws(() => validateSettings({ ...input, timer: { ...timer, target: 0 } }), /Invalid settings/);
});

test("stores four video frames and rejects incomplete animation data", () => {
  const input = { ...settings, animation: [settings.background, settings.background, settings.background] };
  const frames = Array.from({ length: 4 }, (_, i) => {
    const data = new Uint8ClampedArray(240 * 240 * 4);
    data[0] = i * 32;
    return data;
  });
  const image = makeDeviceSpiffs(input, frames, { ssid: "", password: "" });
  const parsed = SPIFFS.parse(image, { pageSize: 256, objNameLen: 32, metaLen: 4 });
  assert.equal(parsed.warnings.length, 0);
  const config = JSON.parse(new TextDecoder().decode(parsed.files.find(file => file.path === "/settings.json").content));
  assert.equal(config.frameCount, 4);
  assert.equal(config.animation, undefined);
  assert.equal(parsed.files.find(file => file.path === "/frame3.rgb").content[0], 0x60);
  assert.throws(() => makeDeviceSpiffs(input, frames.slice(0, 3), { ssid: "", password: "" }), /decoded/);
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
