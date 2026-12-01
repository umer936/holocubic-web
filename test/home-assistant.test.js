import test from "node:test";
import assert from "node:assert/strict";
import { SPIFFS } from "partitions-tool-esp";
import { validateHomeAssistant } from "../src/home-assistant.js";
import { makeDeviceSpiffs, validateSettings } from "../src/device-settings.js";

const ca = "-----BEGIN CERTIFICATE-----\nYWJjZA==\n-----END CERTIFICATE-----\n";
const wifi = { ssid: "network", password: "password" };
const connection = { enabled: true, url: "https://home.example.com:8123/", entity: "sensor.temperature", token: "secret-token", ca };
const settings = {
  version: 1, clock: { enabled: true, format24: true, x: 16, y: 16 },
  tilt: { enabled: false, invert: false, threshold: 4000 }, utcOffsetMinutes: 0,
  background: null, homeAssistant: { enabled: true, entity: connection.entity, attribute: "message", x: 16, y: 180 }
};

test("validates HTTPS connection and keeps credentials out of exported settings", () => {
  assert.equal(validateHomeAssistant(connection, wifi).url, "https://home.example.com:8123");
  assert.equal(validateSettings({ ...settings, homeAssistant: { ...settings.homeAssistant, token: connection.token, ca } }).homeAssistant.token, undefined);
  const image = makeDeviceSpiffs(settings, null, wifi, null, connection);
  const files = SPIFFS.parse(image, { pageSize: 256, objNameLen: 32, metaLen: 4 }).files;
  const config = JSON.parse(new TextDecoder().decode(files.find(file => file.path === "/settings.json").content));
  assert.equal(config.homeAssistant.token, connection.token);
  assert.equal(config.homeAssistant.ca, ca);
  assert.equal(config.homeAssistant.entity, connection.entity);
  assert.equal(config.homeAssistant.attribute, "message");
});

test("rejects insecure or malformed connections and missing Wi-Fi", () => {
  assert.equal(validateHomeAssistant({ enabled: false }, { ssid: "" }), null);
  assert.throws(() => validateHomeAssistant({ ...connection, url: "http://home.example.com" }, wifi), /HTTPS/);
  assert.throws(() => validateHomeAssistant({ ...connection, url: "https://u:p@home.example.com" }, wifi), /HTTPS/);
  assert.throws(() => validateHomeAssistant({ ...connection, entity: "sensor.a/path" }, wifi), /entity ID/);
  assert.throws(() => validateHomeAssistant({ ...connection, token: "secret\r\nInjected: yes" }, wifi), /token/);
  assert.throws(() => validateHomeAssistant({ ...connection, ca: "" }, wifi), /certificate/);
  assert.throws(() => validateHomeAssistant(connection, { ssid: "" }), /Wi-Fi/);
  assert.throws(() => validateSettings({ ...settings, homeAssistant: { ...settings.homeAssistant, attribute: "../state" } }), /Invalid settings/);
});
