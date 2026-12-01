import { SPIFFS, createDir, createFile } from "partitions-tool-esp";
import { CLOCK_SPIFFS_SIZE } from "./flash.js";

export function clockLayout(clock) {
  const length = 5 + (clock.showSeconds ? 3 : 0) + (!clock.format24 && clock.showAmPm ? 3 : 0);
  const size = length * 24 <= 240 ? 4 : 3;
  return { size, maxX: 240 - length * 6 * size };
}

export function validateSettings(value) {
  const validInt = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const showSeconds = value?.clock?.showSeconds === undefined ? false : value.clock.showSeconds;
  const showAmPm = value?.clock?.showAmPm === undefined ? false : value.clock.showAmPm;
  if (!value || value.version !== 1 || !value.clock || !value.tilt ||
      typeof value.clock.enabled !== "boolean" || typeof value.clock.format24 !== "boolean" ||
      typeof showSeconds !== "boolean" || typeof showAmPm !== "boolean" ||
      !validInt(value.clock.x, 0, clockLayout({ ...value.clock, showSeconds, showAmPm }).maxX) ||
      !validInt(value.clock.y, 0, 208) ||
      typeof value.tilt.enabled !== "boolean" || typeof value.tilt.invert !== "boolean" ||
      !validInt(value.tilt.threshold, 2000, 12000) || !validInt(value.utcOffsetMinutes, -720, 840) ||
      !(value.background === null || (typeof value.background === "string" && value.background.length <= 1_000_000 &&
        /^data:image\/png;base64,[a-zA-Z0-9+/]+={0,2}$/.test(value.background)))) {
    throw new Error("Invalid settings file. Choose a HoloCubic Web version 1 settings export.");
  }
  return {
    version: 1,
    clock: { enabled: value.clock.enabled, format24: value.clock.format24, showSeconds, showAmPm, x: value.clock.x, y: value.clock.y },
    tilt: { enabled: value.tilt.enabled, invert: value.tilt.invert, threshold: value.tilt.threshold },
    utcOffsetMinutes: value.utcOffsetMinutes,
    background: value.background
  };
}

export function makeDeviceSpiffs(value, rgba, wifi) {
  const settings = validateSettings(value);
  const ssidBytes = typeof wifi?.ssid === "string" ? new TextEncoder().encode(wifi.ssid).length : -1;
  const passwordBytes = typeof wifi?.password === "string" ? new TextEncoder().encode(wifi.password).length : -1;
  if (typeof wifi?.ssid !== "string" || typeof wifi?.password !== "string" ||
      ssidBytes > 32 || passwordBytes > 63 || (passwordBytes > 0 && passwordBytes < 8) ||
      wifi.ssid.includes("\0") || wifi.password.includes("\0") || (!wifi.ssid && wifi.password)) {
    throw new Error("Wi-Fi needs an SSID of at most 32 bytes and a password of 8–63 bytes (or an empty password for an open network).");
  }
  const files = [];
  if (settings.background !== null) {
    if (!(rgba instanceof Uint8ClampedArray) || rgba.length !== 240 * 240 * 4) throw new Error("The background image could not be decoded.");
    const rgb = new Uint8Array(240 * 240 * 2);
    for (let i = 0, j = 0; i < rgba.length; i += 4, j += 2) {
      const color = ((rgba[i] >> 3) << 11) | ((rgba[i + 1] >> 2) << 5) | (rgba[i + 2] >> 3);
      rgb[j] = color >> 8;
      rgb[j + 1] = color & 0xff;
    }
    files.push(createFile("background.rgb", rgb));
  }
  const { background, ...device } = settings;
  files.push(createFile("settings.json", new TextEncoder().encode(JSON.stringify({ ...device, wifi }))));
  return SPIFFS.generate({
    imageSize: CLOCK_SPIFFS_SIZE, pageSize: 256, objNameLen: 32, metaLen: 4,
    useMagic: true, useMagicLength: true, source: createDir("root", files)
  });
}
