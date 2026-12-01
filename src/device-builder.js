import { drawCover } from "./media.js";
import { clockLayout, makeDeviceSpiffs, validateSettings } from "./device-settings.js";

const $ = (selector) => document.querySelector(selector);
const preview = $("#device-preview");
const clock = $("#device-clock-preview");
const status = $("#device-status");
const canvas = document.createElement("canvas");
canvas.width = canvas.height = 240;
let background = null;
let selection = 0;

$("#device-offset").value = -new Date().getTimezoneOffset();

function position(x, y) {
  const clamp = (n, max) => Math.min(max, Math.max(0, Math.round(n)));
  const layout = clockLayout({ format24: $("#device-clock-format").checked,
    showSeconds: $("#device-clock-seconds").checked, showAmPm: $("#device-clock-ampm").checked });
  $("#device-x").max = layout.maxX;
  $("#device-x").value = clamp(x, layout.maxX);
  $("#device-y").value = clamp(y, 208);
  clock.style.left = `${Number($("#device-x").value) / 240 * 100}%`;
  clock.style.top = `${Number($("#device-y").value) / 240 * 100}%`;
}
function updateClockPreview() {
  const format24 = $("#device-clock-format").checked;
  const seconds = $("#device-clock-seconds").checked;
  const ampm = $("#device-clock-ampm").checked;
  $("#device-clock-ampm").disabled = format24;
  const layout = clockLayout({ format24, showSeconds: seconds, showAmPm: ampm });
  clock.textContent = `12:34${seconds ? ":56" : ""}${!format24 && ampm ? " PM" : ""}`;
  clock.style.fontSize = `${layout.size * 8 / 240 * 100}cqw`;
  position(Number($("#device-x").value), Number($("#device-y").value));
}
position(16, 16);
updateClockPreview();
for (const id of ["#device-clock-format", "#device-clock-seconds", "#device-clock-ampm"]) {
  $(id).addEventListener("change", updateClockPreview);
}
for (const id of ["#device-x", "#device-y"]) {
  $(id).addEventListener("change", () => {
    const x = Number($("#device-x").value), y = Number($("#device-y").value);
    if (Number.isFinite(x) && Number.isFinite(y)) position(x, y);
  });
}
$("#device-clock-enabled").addEventListener("change", () => { clock.hidden = !$("#device-clock-enabled").checked; });
clock.addEventListener("keydown", (event) => {
  const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (!offsets[event.key]) return;
  event.preventDefault();
  const [dx, dy] = offsets[event.key];
  position(Number($("#device-x").value) + dx, Number($("#device-y").value) + dy);
});
clock.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  clock.focus();
  const startX = event.clientX, startY = event.clientY;
  const x = Number($("#device-x").value), y = Number($("#device-y").value);
  clock.setPointerCapture(event.pointerId);
  function move(next) {
    const bounds = preview.getBoundingClientRect();
    position(x + (next.clientX - startX) * 240 / bounds.width, y + (next.clientY - startY) * 240 / bounds.height);
  }
  function end() {
    clock.removeEventListener("pointermove", move);
    clock.removeEventListener("pointerup", end);
    clock.removeEventListener("pointercancel", end);
  }
  clock.addEventListener("pointermove", move);
  clock.addEventListener("pointerup", end);
  clock.addEventListener("pointercancel", end);
});

async function loadBackground(blob, current) {
  const image = await createImageBitmap(blob);
  if (current !== selection) { image.close(); return false; }
  const context = canvas.getContext("2d");
  if (!context) { image.close(); throw new Error("Canvas is unavailable."); }
  drawCover(context, image, image.width, image.height);
  image.close();
  background = canvas.toDataURL("image/png");
  preview.style.backgroundImage = `url(${background})`;
  return true;
}

$("#device-background").addEventListener("change", async (event) => {
  const current = ++selection;
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (await loadBackground(file, current)) status.textContent = "Background ready.";
  } catch (error) {
    if (current === selection) status.textContent = `Could not load background: ${error.message}`;
  }
});
$("#device-clear-background").addEventListener("click", () => {
  selection++;
  background = null;
  preview.style.backgroundImage = "";
  $("#device-background").value = "";
});

function readSettings() {
  return validateSettings({
    version: 1,
    clock: { enabled: $("#device-clock-enabled").checked, format24: $("#device-clock-format").checked,
      showSeconds: $("#device-clock-seconds").checked, showAmPm: $("#device-clock-ampm").checked,
      x: Number($("#device-x").value), y: Number($("#device-y").value) },
    tilt: { enabled: $("#device-tilt-enabled").checked, invert: $("#device-tilt-invert").checked,
      threshold: Number($("#device-threshold").value) },
    utcOffsetMinutes: Number($("#device-offset").value), background
  });
}

export function makeDeviceImage() {
  const settings = readSettings();
  const pixels = background ? canvas.getContext("2d").getImageData(0, 0, 240, 240).data : null;
  return makeDeviceSpiffs(settings, pixels, { ssid: $("#device-ssid").value, password: $("#device-password").value });
}

$("#device-export").addEventListener("click", () => {
  try {
    const url = URL.createObjectURL(new Blob([JSON.stringify(readSettings(), null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "holocubic-web-settings.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = "Settings exported without Wi-Fi credentials.";
  } catch (error) { status.textContent = error.message; }
});

$("#device-import").addEventListener("change", async (event) => {
  const current = ++selection;
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 1_100_000) throw new Error("Settings file is too large.");
    const data = validateSettings(JSON.parse(await file.text()));
    if (data.background) {
      const response = await fetch(data.background);
      if (!response.ok || !await loadBackground(await response.blob(), current)) return;
    } else {
      if (current !== selection) return;
      background = null;
      preview.style.backgroundImage = "";
    }
    if (current !== selection) return;
    $("#device-background").value = "";
    $("#device-clock-enabled").checked = data.clock.enabled;
    clock.hidden = !data.clock.enabled;
    $("#device-clock-format").checked = data.clock.format24;
    $("#device-clock-seconds").checked = data.clock.showSeconds;
    $("#device-clock-ampm").checked = data.clock.showAmPm;
    $("#device-tilt-enabled").checked = data.tilt.enabled;
    $("#device-tilt-invert").checked = data.tilt.invert;
    $("#device-threshold").value = data.tilt.threshold;
    $("#device-offset").value = data.utcOffsetMinutes;
    position(data.clock.x, data.clock.y);
    updateClockPreview();
    status.textContent = "Settings imported. Wi-Fi credentials were not changed.";
  } catch (error) {
    if (current === selection) status.textContent = `Could not import settings: ${error.message}`;
  } finally { event.target.value = ""; }
});
