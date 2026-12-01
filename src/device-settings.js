import { SPIFFS, createDir, createFile } from "partitions-tool-esp";
import { CLOCK_SPIFFS_SIZE } from "./flash.js";
import { validateHomeAssistant } from "./home-assistant.js";

export function clockLayout(clock) {
  const length = 5 + (clock.showSeconds ? 3 : 0) + (!clock.format24 && clock.showAmPm ? 3 : 0);
  const size = length * 24 <= 240 ? 4 : 3;
  return { size, maxX: 240 - length * 6 * size };
}

export function validateSettings(value) {
  const validInt = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const showSeconds = value?.clock?.showSeconds === undefined ? false : value.clock.showSeconds;
  const showAmPm = value?.clock?.showAmPm === undefined ? false : value.clock.showAmPm;
  const layers = value?.layers === undefined ? [] : value.layers;
  const animation = value?.animation === undefined ? [] : value.animation;
  const frameRate = value?.frameRate === undefined ? 2 : value.frameRate;
  const tiltBackground = value?.tiltBackground === undefined ? null : value.tiltBackground;
  const timer = value?.timer === undefined ? { enabled: false, target: 0, x: 16, y: 80 } : value.timer;
  const homeAssistant = value?.homeAssistant === undefined ? { enabled: false, x: 16, y: 180, entity: "" } : value.homeAssistant;
  const haAttribute = homeAssistant?.attribute === undefined ? "" : homeAssistant.attribute;
  const validPng = (data) => typeof data === "string" && data.length <= 1_000_000 &&
    /^data:image\/png;base64,[a-zA-Z0-9+/]+={0,2}$/.test(data);
  if (!value || value.version !== 1 || !value.clock || !value.tilt ||
      typeof value.clock.enabled !== "boolean" || typeof value.clock.format24 !== "boolean" ||
      typeof showSeconds !== "boolean" || typeof showAmPm !== "boolean" ||
      !validInt(value.clock.x, 0, clockLayout({ ...value.clock, showSeconds, showAmPm }).maxX) ||
      !validInt(value.clock.y, 0, 208) ||
      typeof value.tilt.enabled !== "boolean" || typeof value.tilt.invert !== "boolean" ||
      !validInt(value.tilt.threshold, 2000, 12000) || !validInt(value.utcOffsetMinutes, -720, 840) ||
      !(value.background === null || validPng(value.background)) ||
      !(tiltBackground === null || validPng(tiltBackground)) ||
      !Array.isArray(animation) || animation.length > 5 || !validInt(frameRate, 1, 3) ||
      (animation.length > 0 && value.background === null) || !animation.every(validPng) ||
      !Array.isArray(layers) || layers.length > 4 ||
      !layers.every(layer => layer && validPng(layer.image) &&
        validInt(layer.width, 1, 240) && validInt(layer.height, 1, 240) &&
        validInt(layer.x, 0, 240 - layer.width) && validInt(layer.y, 0, 240 - layer.height)) ||
      !timer || typeof timer.enabled !== "boolean" ||
      !validInt(timer.target, timer.enabled ? 1 : 0, 2147483647) ||
      !validInt(timer.x, 0, 42) || !validInt(timer.y, 0, 216) ||
      !homeAssistant || typeof homeAssistant.enabled !== "boolean" ||
      typeof homeAssistant.entity !== "string" || homeAssistant.entity.length > 64 ||
      typeof haAttribute !== "string" || (haAttribute !== "" && !/^[a-zA-Z0-9_]{1,32}$/.test(haAttribute)) ||
      (homeAssistant.enabled && !/^[a-z0-9_]+\.[a-z0-9_]+$/.test(homeAssistant.entity)) ||
      !validInt(homeAssistant.x, 0, 24) || !validInt(homeAssistant.y, 0, 224)) {
    throw new Error("Invalid settings file. Choose a HoloCubic Web version 1 settings export.");
  }
  return {
    version: 1,
    clock: { enabled: value.clock.enabled, format24: value.clock.format24, showSeconds, showAmPm, x: value.clock.x, y: value.clock.y },
    tilt: { enabled: value.tilt.enabled, invert: value.tilt.invert, threshold: value.tilt.threshold },
    utcOffsetMinutes: value.utcOffsetMinutes,
    background: value.background, tiltBackground,
    animation: [...animation], frameRate,
    layers: layers.map(({ image, x, y, width, height }) => ({ image, x, y, width, height })),
    timer: { enabled: timer.enabled, target: timer.target, x: timer.x, y: timer.y },
    homeAssistant: { enabled: homeAssistant.enabled, entity: homeAssistant.entity, attribute: haAttribute, x: homeAssistant.x, y: homeAssistant.y }
  };
}

export function makeDeviceSpiffs(value, rgba, wifi, tiltRgba = null, connection = null) {
  const settings = validateSettings(value);
  const ssidBytes = typeof wifi?.ssid === "string" ? new TextEncoder().encode(wifi.ssid).length : -1;
  const passwordBytes = typeof wifi?.password === "string" ? new TextEncoder().encode(wifi.password).length : -1;
  if (typeof wifi?.ssid !== "string" || typeof wifi?.password !== "string" ||
      ssidBytes > 32 || passwordBytes > 63 || (passwordBytes > 0 && passwordBytes < 8) ||
      wifi.ssid.includes("\0") || wifi.password.includes("\0") || (!wifi.ssid && wifi.password)) {
    throw new Error("Wi-Fi needs an SSID of at most 32 bytes and a password of 8–63 bytes (or an empty password for an open network).");
  }
  const homeAssistant = validateHomeAssistant({ ...connection, ...settings.homeAssistant }, wifi);
  const files = [];
  function addImage(path, frame) {
    if (!(frame instanceof Uint8ClampedArray) || frame.length !== 240 * 240 * 4) {
      throw new Error("The background image or video could not be decoded.");
    }
    const rgb = new Uint8Array(240 * 240 * 2);
    for (let i = 0, j = 0; i < frame.length; i += 4, j += 2) {
      const color = ((frame[i] >> 3) << 11) | ((frame[i + 1] >> 2) << 5) | (frame[i + 2] >> 3);
      rgb[j] = color >> 8;
      rgb[j + 1] = color & 0xff;
    }
    files.push(createFile(path, rgb));
  }
  if (settings.background !== null || settings.layers.length) {
    const frames = Array.isArray(rgba) ? rgba : [rgba];
    if (frames.length !== settings.animation.length + 1 ||
        frames.some(frame => !(frame instanceof Uint8ClampedArray) || frame.length !== 240 * 240 * 4)) {
      throw new Error("The background image or video could not be decoded.");
    }
    for (const [index, frame] of frames.entries()) {
      addImage(index === 0 ? "background.rgb" : `frame${index}.rgb`, frame);
    }
  }
  if (settings.tiltBackground) addImage("tilt.rgb", tiltRgba);
  const { background, tiltBackground, layers, animation, homeAssistant: layout, ...device } = settings;
  files.push(createFile("settings.json", new TextEncoder().encode(JSON.stringify({
    ...device, frameCount: animation.length + 1, tiltImage: Boolean(tiltBackground), wifi,
    homeAssistant: { ...layout, ...homeAssistant }
  }))));
  return SPIFFS.generate({
    imageSize: CLOCK_SPIFFS_SIZE, pageSize: 256, objNameLen: 32, metaLen: 4,
    useMagic: true, useMagicLength: true, source: createDir("root", files)
  });
}
