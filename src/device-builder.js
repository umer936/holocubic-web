import { drawCover } from "./media.js";
import { clockLayout, makeDeviceSpiffs, validateSettings } from "./device-settings.js";
import { applyLayoutSuggestion, layoutPrompt } from "./layout-suggestions.js";
import { generateAiLayout } from "./ai-layout.js";

const $ = (selector) => document.querySelector(selector);
const preview = $("#device-preview");
const clock = $("#device-clock-preview");
const status = $("#device-status");
const canvas = document.createElement("canvas");
canvas.width = canvas.height = 240;
let background = null;
let tiltBackground = null;
let tiltSelection = 0;
let previewTilt = false;
let animation = [];
let animationTimer;
let backgroundLoading = 0;
let selection = 0;
let layers = [];
let selectedLayer = null;
let layerLoading = 0;
const timerPreview = document.createElement("button");
timerPreview.type = "button";
timerPreview.className = "preview-widget device-preview-timer";
timerPreview.textContent = "01:23:45";
timerPreview.setAttribute("aria-label", "Countdown: drag or use arrow keys");
timerPreview.hidden = true;
preview.append(timerPreview);
let timerX = 16, timerY = 80;
const haPreview = document.createElement("button");
haPreview.type = "button";
haPreview.className = "preview-widget device-preview-ha";
haPreview.textContent = "HA: 22.5";
haPreview.setAttribute("aria-label", "Home Assistant state: drag or use arrow keys");
haPreview.hidden = true;
preview.append(haPreview);
let haX = 16, haY = 180;

function localDateTime(timestamp) {
  const date = new Date(timestamp);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
$("#timer-target").value = localDateTime(Date.now() + 3600000);

function moveElement(element, getPosition, setPosition) {
  element.addEventListener("keydown", (event) => {
    const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!offsets[event.key]) return;
    event.preventDefault();
    const [x, y] = getPosition(), [dx, dy] = offsets[event.key];
    setPosition(x + dx, y + dy);
  });
  element.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    element.focus();
    const [x, y] = getPosition(), startX = event.clientX, startY = event.clientY;
    element.setPointerCapture(event.pointerId);
    function move(next) {
      const bounds = preview.getBoundingClientRect();
      setPosition(x + (next.clientX - startX) * 240 / bounds.width, y + (next.clientY - startY) * 240 / bounds.height);
    }
    function end() {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", end);
      element.removeEventListener("pointercancel", end);
    }
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", end);
    element.addEventListener("pointercancel", end);
  });
}

function positionTimer(x, y) {
  timerX = Math.max(0, Math.min(42, Math.round(x)));
  timerY = Math.max(0, Math.min(216, Math.round(y)));
  timerPreview.style.left = `${timerX / 240 * 100}%`;
  timerPreview.style.top = `${timerY / 240 * 100}%`;
}
positionTimer(timerX, timerY);
moveElement(timerPreview, () => [timerX, timerY], positionTimer);
$("#timer-enabled").addEventListener("change", () => { timerPreview.hidden = !$("#timer-enabled").checked; });
$("#timer-focus").addEventListener("click", () => {
  $("#timer-target").value = localDateTime(Date.now() + 25 * 60 * 1000);
  $("#timer-enabled").checked = true;
  timerPreview.hidden = false;
  setTiltPreview(false);
  $("#editor-status").textContent = "Countdown set for 25 minutes from now. Install to send it to the device.";
});
function positionHa(x, y) {
  haX = Math.max(0, Math.min(24, Math.round(x)));
  haY = Math.max(0, Math.min(224, Math.round(y)));
  haPreview.style.left = `${haX / 240 * 100}%`;
  haPreview.style.top = `${haY / 240 * 100}%`;
}
positionHa(haX, haY);
moveElement(haPreview, () => [haX, haY], positionHa);
$("#ha-enabled").addEventListener("change", () => { haPreview.hidden = !$("#ha-enabled").checked; });

const editor = $("#canvas-editor");
const previewParent = preview.parentElement;
$("#open-editor").addEventListener("click", () => {
  $("#editor-stage").append(preview);
  editor.showModal();
});
$("#close-editor").addEventListener("click", () => editor.close());
editor.addEventListener("close", () => {
  previewParent.insertBefore(preview, $("#open-editor"));
  setTiltPreview(false);
  selectLayer(null);
});

function selectLayer(layer) {
  selectedLayer = layer;
  for (const item of layers) item.element.classList.toggle("selected", item === layer);
  $("#layer-controls").hidden = !layer;
  if (layer) {
    $("#layer-width").value = layer.width;
    $("#layer-height").value = layer.height;
  }
}

function positionLayer(layer, x, y) {
  layer.x = Math.max(0, Math.min(240 - layer.width, Math.round(x)));
  layer.y = Math.max(0, Math.min(240 - layer.height, Math.round(y)));
  layer.element.style.left = `${layer.x / 240 * 100}%`;
  layer.element.style.top = `${layer.y / 240 * 100}%`;
  layer.element.style.width = `${layer.width / 240 * 100}%`;
  layer.element.style.height = `${layer.height / 240 * 100}%`;
}

async function decodeLayer(data) {
  const image = new Image();
  image.src = data.image;
  await image.decode();
  return { ...data, bitmap: image };
}

function attachLayer(layer) {
  const element = document.createElement("div");
  element.tabIndex = 0;
  element.setAttribute("role", "button");
  element.className = "preview-widget image-layer";
  element.setAttribute("aria-label", "Image: drag or use arrow keys");
  element.style.backgroundImage = `url(${layer.image})`;
  element.addEventListener("focus", () => selectLayer(layer));
  layer.element = element;
  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "layer-resize-handle";
  handle.setAttribute("aria-label", "Resize image: drag or use arrow keys");
  function resize(width, height) {
    layer.width = Math.max(1, Math.min(240 - layer.x, Math.round(width)));
    layer.height = Math.max(1, Math.min(240 - layer.y, Math.round(height)));
    positionLayer(layer, layer.x, layer.y);
    $("#layer-width").value = layer.width;
    $("#layer-height").value = layer.height;
  }
  handle.addEventListener("keydown", (event) => {
    const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!offsets[event.key]) return;
    event.preventDefault();
    event.stopPropagation();
    const [dx, dy] = offsets[event.key];
    resize(layer.width + dx, layer.height + dy);
  });
  handle.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    event.preventDefault();
    selectLayer(layer);
    handle.focus();
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX, startY = event.clientY, width = layer.width, height = layer.height;
    function move(next) {
      const bounds = preview.getBoundingClientRect();
      resize(width + (next.clientX - startX) * 240 / bounds.width, height + (next.clientY - startY) * 240 / bounds.height);
    }
    function end() {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
    }
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  });
  element.append(handle);
  layers.push(layer);
  preview.append(element);
  positionLayer(layer, layer.x, layer.y);
  moveElement(element, () => [layer.x, layer.y], (x, y) => positionLayer(layer, x, y));
}

$("#editor-add-image").addEventListener("change", async (event) => {
  const files = [...event.target.files];
  if (layerLoading) {
    $("#editor-status").textContent = "Wait for the current item to finish loading.";
    event.target.value = "";
    return;
  }
  if (layers.length + files.length > 4) {
    $("#editor-status").textContent = "You can add up to four images.";
    event.target.value = "";
    return;
  }
  layerLoading++;
  event.target.disabled = true;
  try {
    for (const file of files) {
      const source = await createImageBitmap(file);
      const scale = Math.min(120 / source.width, 120 / source.height);
      const width = Math.max(1, Math.round(source.width * scale)), height = Math.max(1, Math.round(source.height * scale));
      const imageCanvas = document.createElement("canvas");
      imageCanvas.width = width; imageCanvas.height = height;
      imageCanvas.getContext("2d").drawImage(source, 0, 0, width, height);
      source.close();
      const layer = await decodeLayer({ image: imageCanvas.toDataURL("image/png"), x: 0, y: 0, width, height });
      attachLayer(layer);
      selectLayer(layer);
    }
    setTiltPreview(false);
    $("#editor-status").textContent = "Images added. Drag or select an image to edit it.";
  } catch (error) {
    $("#editor-status").textContent = `Could not add image: ${error.message}`;
  } finally { layerLoading--; event.target.disabled = false; event.target.value = ""; }
});

$("#editor-add-drawing").addEventListener("click", async () => {
  if (layerLoading) {
    $("#editor-status").textContent = "Wait for the current item to finish loading.";
    return;
  }
  if (layers.length >= 4) {
    $("#editor-status").textContent = "You can add up to four images, text items, or shapes.";
    return;
  }
  const kind = $("#drawing-kind").value;
  const text = $("#drawing-text").value.trim();
  if (kind === "text" && !text) {
    $("#editor-status").textContent = "Enter some text first.";
    return;
  }
  layerLoading++;
  $("#editor-add-drawing").disabled = true;
  try {
    const drawing = document.createElement("canvas");
    const context = drawing.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable.");
    context.font = "bold 24px sans-serif";
    drawing.width = kind === "text" ? Math.min(240, Math.ceil(context.measureText(text).width) + 4) : 64;
    drawing.height = kind === "text" ? 32 : 64;
    context.fillStyle = $("#drawing-color").value;
    if (kind === "text") {
      context.font = "bold 24px sans-serif";
      context.textBaseline = "middle";
      context.fillText(text, 2, 16, 236);
    } else if (kind === "circle") {
      context.beginPath();
      context.arc(32, 32, 28, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillRect(4, 4, 56, 56);
    }
    const layer = await decodeLayer({ image: drawing.toDataURL("image/png"), x: 0, y: 0, width: drawing.width, height: drawing.height });
    attachLayer(layer);
    selectLayer(layer);
    setTiltPreview(false);
    $("#editor-status").textContent = "Added. Drag the item or its corner to resize it.";
  } catch (error) {
    $("#editor-status").textContent = `Could not add item: ${error.message}`;
  } finally { layerLoading--; $("#editor-add-drawing").disabled = false; }
});
for (const dimension of ["width", "height"]) {
  $(`#layer-${dimension}`).addEventListener("change", (event) => {
    if (!selectedLayer) return;
    const n = Number(event.target.value);
    if (!Number.isInteger(n) || n < 1 || n > 240) { event.target.value = selectedLayer[dimension]; return; }
    selectedLayer[dimension] = n;
    positionLayer(selectedLayer, selectedLayer.x, selectedLayer.y);
  });
}
$("#layer-remove").addEventListener("click", () => {
  if (!selectedLayer) return;
  selectedLayer.element.remove();
  layers = layers.filter(layer => layer !== selectedLayer);
  selectLayer(null);
});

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
  animation = [];
  updateBackgroundPreview();
  return true;
}

function updateBackgroundPreview() {
  clearInterval(animationTimer);
  const frames = background ? [background, ...animation] : [];
  let index = 0;
  const displayFrame = () => {
    const frame = previewTilt && tiltBackground ? tiltBackground : frames[index];
    preview.style.backgroundImage = frame ? `url(${frame})` : "";
  };
  displayFrame();
  if (frames.length > 1 && !(previewTilt && tiltBackground)) {
    animationTimer = setInterval(() => {
      index = (index + 1) % frames.length;
      displayFrame();
    }, 1000 / Number($("#animation-fps").value));
  }
}
$("#animation-fps").addEventListener("change", updateBackgroundPreview);

function setTiltPreview(enabled) {
  previewTilt = enabled;
  preview.classList.toggle("tilt-preview", enabled);
  preview.classList.toggle("has-tilt-image", Boolean(tiltBackground));
  $("#tilt-preview").setAttribute("aria-pressed", String(enabled));
  $("#tilt-preview").textContent = enabled ? "Return to clock view" : "Preview tilt view";
  updateBackgroundPreview();
}

$("#tilt-preview").addEventListener("click", () => setTiltPreview(!previewTilt));
$("#tilt-clear").addEventListener("click", () => {
  tiltSelection++;
  tiltBackground = null;
  $("#tilt-background").value = "";
  $("#tilt-status").textContent = "Tilt view uses the main background.";
  setTiltPreview(previewTilt);
});
$("#tilt-background").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const current = ++tiltSelection;
  backgroundLoading++;
  try {
    const image = await createImageBitmap(file);
    try {
      if (current !== tiltSelection) return;
      const target = document.createElement("canvas");
      target.width = target.height = 240;
      const context = target.getContext("2d");
      if (!context) throw new Error("Canvas is unavailable.");
      drawCover(context, image, image.width, image.height);
      tiltBackground = target.toDataURL("image/png");
      $("#tilt-status").textContent = "Tilt image ready. Enable tilt switching and install to use it.";
      setTiltPreview(true);
    } finally { image.close(); }
  } catch (error) {
    if (current === tiltSelection) $("#tilt-status").textContent = `Could not load tilt image: ${error.message}`;
  } finally { backgroundLoading--; event.target.value = ""; }
});

$("#editor-apply-effect").addEventListener("click", () => {
  selection++;
  const context = canvas.getContext("2d");
  if (!context) {
    $("#editor-status").textContent = "Canvas is unavailable.";
    return;
  }
  const frames = [];
  let firstFrame;
  for (let frame = 0; frame < 4; frame++) {
    context.fillStyle = "#000";
    context.fillRect(0, 0, 240, 240);
    if ($("#editor-effect").value === "orbit") {
      context.strokeStyle = "#16434b";
      context.lineWidth = 2;
      context.beginPath();
      context.ellipse(120, 120, 88, 55, -0.5, 0, Math.PI * 2);
      context.stroke();
      for (let light = 0; light < 3; light++) {
        const angle = frame * Math.PI / 2 + light * Math.PI * 2 / 3;
        const x = 120 + 88 * Math.cos(angle) * Math.cos(-0.5) - 55 * Math.sin(angle) * Math.sin(-0.5);
        const y = 120 + 88 * Math.cos(angle) * Math.sin(-0.5) + 55 * Math.sin(angle) * Math.cos(-0.5);
        context.fillStyle = ["#6dfbe7", "#81a7ff", "#ffbaeb"][light];
        context.beginPath();
        context.arc(x, y, 5, 0, Math.PI * 2);
        context.fill();
      }
    } else if ($("#editor-effect").value === "pulse") {
      context.strokeStyle = ["#266c87", "#45b8d5", "#9cf5ff", "#45b8d5"][frame];
      context.lineWidth = 5;
      context.beginPath();
      context.arc(120, 120, [65, 72, 79, 72][frame], 0, Math.PI * 2);
      context.stroke();
    } else {
      const stars = [[30, 48], [76, 158], [106, 34], [174, 56], [209, 137], [165, 206], [43, 210], [128, 125]];
      for (const [index, [x, y]] of stars.entries()) {
        const bright = (index + frame) % 4 === 0;
        context.fillStyle = bright ? "#dbfaff" : "#4385a5";
        const size = bright ? 5 : 2;
        context.fillRect(x - size, y - 1, size * 2 + 1, 2);
        context.fillRect(x - 1, y - size, 2, size * 2 + 1);
      }
    }
    frames.push(canvas.toDataURL("image/png"));
    if (frame === 0) firstFrame = context.getImageData(0, 0, 240, 240);
  }
  background = frames[0];
  animation = frames.slice(1);
  context.putImageData(firstFrame, 0, 0);
  $("#device-background").value = "";
  $("#editor-background").value = "";
  setTiltPreview(false);
  $("#editor-status").textContent = "Animation ready. Install to send it to the device.";
  status.textContent = "Animation ready.";
});
$("#editor-desk-starter").addEventListener("click", () => {
  $("#editor-effect").value = "stars";
  $("#editor-apply-effect").click();
  $("#timer-focus").click();
  positionTimer(16, 80);
  $("#editor-status").textContent = "Space & focus ready. The countdown ends about 25 minutes from now; install to send it to the device.";
});

function mediaEvent(element, name) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("Timed out loading the video.")), 15000);
    function finish(error) {
      clearTimeout(timer);
      element.removeEventListener(name, success);
      element.removeEventListener("error", failure);
      error ? reject(error) : resolve();
    }
    function success() { finish(); }
    function failure() { finish(new Error("The browser could not decode this video.")); }
    element.addEventListener(name, success, { once: true });
    element.addEventListener("error", failure, { once: true });
  });
}

async function loadVideoBackground(file, current) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  try {
    const ready = mediaEvent(video, "loadeddata");
    video.src = url;
    await ready;
    if (!video.videoWidth || !video.videoHeight || !Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error("Video dimensions or duration are unavailable.");
    }
    const capture = document.createElement("canvas");
    capture.width = capture.height = 240;
    const context = capture.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable.");
    const frames = [];
    const fps = Number($("#animation-fps").value);
    const count = Math.min(6, Math.max(1, Math.ceil(video.duration * fps)));
    for (let i = 0; i < count; i++) {
      if (current !== selection) return false;
      if (i) {
        const seeked = mediaEvent(video, "seeked");
        video.currentTime = Math.min(i / fps, Math.max(0, video.duration - 0.001));
        await seeked;
      }
      drawCover(context, video, video.videoWidth, video.videoHeight);
      frames.push(capture.toDataURL("image/png"));
    }
    const response = await fetch(frames[0]);
    if (!response.ok || !await loadBackground(await response.blob(), current)) return false;
    animation = frames.slice(1);
    updateBackgroundPreview();
    return true;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

async function chooseBackground(event) {
  const current = ++selection;
  const file = event.target.files[0];
  if (!file) return;
  $(event.target.id === "device-background" ? "#editor-background" : "#device-background").value = "";
  backgroundLoading++;
  try {
    const loaded = file.type.startsWith("video/")
      ? await loadVideoBackground(file, current)
      : await loadBackground(file, current);
    if (loaded) {
      setTiltPreview(false);
      status.textContent = animation.length ? "Video background ready." : "Background ready.";
      $("#editor-status").textContent = status.textContent;
    }
  } catch (error) {
    if (current === selection) {
      status.textContent = `Could not load background: ${error.message}`;
      $("#editor-status").textContent = status.textContent;
    }
  } finally { backgroundLoading--; }
}
for (const id of ["#device-background", "#editor-background"]) {
  $(id).addEventListener("change", chooseBackground);
}
$("#device-clear-background").addEventListener("click", () => {
  selection++;
  background = null;
  animation = [];
  updateBackgroundPreview();
  $("#device-background").value = "";
  $("#editor-background").value = "";
});

function readSettings() {
  if (layerLoading || backgroundLoading) throw new Error("Wait for media to finish loading.");
  const timerEnabled = $("#timer-enabled").checked;
  const target = timerEnabled ? Math.floor(new Date($("#timer-target").value).getTime() / 1000) : 0;
  return validateSettings({
    version: 1,
    clock: { enabled: $("#device-clock-enabled").checked, format24: $("#device-clock-format").checked,
      showSeconds: $("#device-clock-seconds").checked, showAmPm: $("#device-clock-ampm").checked,
      x: Number($("#device-x").value), y: Number($("#device-y").value) },
    tilt: { enabled: $("#device-tilt-enabled").checked, invert: $("#device-tilt-invert").checked,
      threshold: Number($("#device-threshold").value) },
    utcOffsetMinutes: Number($("#device-offset").value), background, animation, tiltBackground, frameRate: Number($("#animation-fps").value),
    layers: layers.map(({ image, x, y, width, height }) => ({ image, x, y, width, height })),
    timer: { enabled: timerEnabled, target, x: timerX, y: timerY },
    homeAssistant: { enabled: $("#ha-enabled").checked, entity: $("#ha-entity").value.trim(),
      attribute: $("#ha-attribute").value.trim(), x: haX, y: haY }
  });
}

$("#ai-prompt").value = layoutPrompt();
$("#ai-generate").addEventListener("click", async () => {
  const button = $("#ai-generate");
  button.disabled = true;
  $("#ai-status").textContent = "Requesting a suggestion...";
  try {
    const suggested = await generateAiLayout({
      instructions: $("#ai-instructions").value, token: $("#ai-key").value,
      consent: $("#ai-consent").checked, signal: AbortSignal.timeout(30000)
    });
    applyLayoutSuggestion(readSettings(), suggested);
    $("#ai-suggestion").value = JSON.stringify(suggested, null, 2);
    $("#ai-status").textContent = "Suggestion ready. Select Apply suggestion to preview it.";
  } catch (error) {
    $("#ai-status").textContent = `Could not generate suggestion: ${error.message}`;
  } finally { $("#ai-key").value = ""; $("#ai-consent").checked = false; button.disabled = false; }
});
$("#ai-copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("#ai-prompt").value);
    $("#ai-status").textContent = "Prompt copied. Paste it into your chosen AI tool.";
  } catch {
    $("#ai-prompt").select();
    $("#ai-status").textContent = "Clipboard unavailable. Copy the selected prompt manually.";
  }
});
$("#ai-apply").addEventListener("click", () => {
  try {
    const reply = JSON.parse($("#ai-suggestion").value);
    const suggested = applyLayoutSuggestion(readSettings(), reply);
    if (reply.effect && reply.effect !== "keep") {
      $("#editor-effect").value = reply.effect;
      $("#editor-apply-effect").click();
    }
    $("#device-clock-format").checked = suggested.clock.format24;
    $("#device-clock-seconds").checked = suggested.clock.showSeconds;
    $("#device-clock-ampm").checked = suggested.clock.showAmPm;
    position(suggested.clock.x, suggested.clock.y);
    updateClockPreview();
    positionTimer(suggested.timer.x, suggested.timer.y);
    setTiltPreview(false);
    $("#ai-status").textContent = "Suggestion applied to the preview. Install to use it.";
  } catch (error) {
    $("#ai-status").textContent = `Could not apply suggestion: ${error.message}`;
  }
});

export async function makeDeviceImage() {
  const settings = readSettings();
  let pixels = null;
  if (background || layers.length) {
    const flattened = document.createElement("canvas");
    flattened.width = flattened.height = 240;
    const context = flattened.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable.");
    const snapshot = layers.map(({ bitmap, x, y, width, height }) => ({ bitmap, x, y, width, height }));
    const frames = [background, ...animation];
    pixels = [];
    for (const [index, frame] of frames.entries()) {
      context.fillStyle = "#000";
      context.fillRect(0, 0, 240, 240);
      if (frame) {
        if (index === 0) context.drawImage(canvas, 0, 0);
        else {
          const bitmap = await createImageBitmap(await (await fetch(frame)).blob());
          context.drawImage(bitmap, 0, 0);
          bitmap.close();
        }
      }
      for (const layer of snapshot) context.drawImage(layer.bitmap, layer.x, layer.y, layer.width, layer.height);
      pixels.push(context.getImageData(0, 0, 240, 240).data);
    }
  }
  let tiltPixels = null;
  if (settings.tiltBackground) {
    const image = await createImageBitmap(await (await fetch(settings.tiltBackground)).blob());
    try {
      const tiltCanvas = document.createElement("canvas");
      tiltCanvas.width = tiltCanvas.height = 240;
      const context = tiltCanvas.getContext("2d");
      if (!context) throw new Error("Canvas is unavailable.");
      drawCover(context, image, image.width, image.height);
      tiltPixels = context.getImageData(0, 0, 240, 240).data;
    } finally { image.close(); }
  }
  return makeDeviceSpiffs(settings, pixels, { ssid: $("#device-ssid").value, password: $("#device-password").value }, tiltPixels,
    { url: $("#ha-url").value.trim(), token: $("#ha-token").value, ca: $("#ha-ca").value });
}

$("#device-export").addEventListener("click", () => {
  try {
    const url = URL.createObjectURL(new Blob([JSON.stringify(readSettings(), null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "holocubic-web-settings.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = "Settings exported without Wi-Fi or Home Assistant credentials.";
  } catch (error) { status.textContent = error.message; }
});

$("#device-import").addEventListener("change", async (event) => {
  const current = ++selection;
  const currentTilt = ++tiltSelection;
  const file = event.target.files[0];
  if (!file) return;
  backgroundLoading++;
  try {
    if (layerLoading) throw new Error("Wait for images to finish loading.");
    if (file.size > 5_100_000) throw new Error("Settings file is too large.");
    const data = validateSettings(JSON.parse(await file.text()));
    const importedLayers = await Promise.all(data.layers.map(decodeLayer));
    await Promise.all(data.animation.map(async frame => {
      const image = new Image();
      image.src = frame;
      await image.decode();
    }));
    if (data.tiltBackground) {
      const image = new Image();
      image.src = data.tiltBackground;
      await image.decode();
    }
    if (data.background) {
      const response = await fetch(data.background);
      if (!response.ok || !await loadBackground(await response.blob(), current)) return;
    } else {
      if (current !== selection) return;
      background = null;
      animation = [];
      updateBackgroundPreview();
    }
    if (current !== selection || currentTilt !== tiltSelection) return;
    animation = data.animation;
    $("#animation-fps").value = data.frameRate;
    tiltBackground = data.tiltBackground;
    $("#tilt-status").textContent = tiltBackground ? "Tilt image imported." : "Tilt view uses the main background.";
    setTiltPreview(false);
    $("#device-background").value = "";
    $("#editor-background").value = "";
    $("#device-clock-enabled").checked = data.clock.enabled;
    clock.hidden = !data.clock.enabled;
    $("#device-clock-format").checked = data.clock.format24;
    $("#device-clock-seconds").checked = data.clock.showSeconds;
    $("#device-clock-ampm").checked = data.clock.showAmPm;
    $("#device-tilt-enabled").checked = data.tilt.enabled;
    $("#device-tilt-invert").checked = data.tilt.invert;
    $("#device-threshold").value = data.tilt.threshold;
    $("#device-offset").value = data.utcOffsetMinutes;
    for (const layer of layers) layer.element.remove();
    layers = [];
    selectLayer(null);
    for (const layer of importedLayers) attachLayer(layer);
    $("#timer-enabled").checked = data.timer.enabled;
    timerPreview.hidden = !data.timer.enabled;
    if (data.timer.target) $("#timer-target").value = localDateTime(data.timer.target * 1000);
    positionTimer(data.timer.x, data.timer.y);
    $("#ha-enabled").checked = data.homeAssistant.enabled;
    $("#ha-entity").value = data.homeAssistant.entity;
    $("#ha-attribute").value = data.homeAssistant.attribute;
    haPreview.hidden = !data.homeAssistant.enabled;
    positionHa(data.homeAssistant.x, data.homeAssistant.y);
    position(data.clock.x, data.clock.y);
    updateClockPreview();
    status.textContent = "Settings imported. Wi-Fi credentials were not changed.";
  } catch (error) {
    if (current === selection) status.textContent = `Could not import settings: ${error.message}`;
  } finally { backgroundLoading--; event.target.value = ""; }
});
