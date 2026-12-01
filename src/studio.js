import { drawCover } from "./media.js";
import { WIDGETS, makeEsphomeConfig } from "./scene.js";

const $ = (selector) => document.querySelector(selector);
const widgets = WIDGETS.map((widget) => ({ ...widget, enabled: !!widget.enabled, entity: "", attribute: "" }));
const preview = $("#studio-preview");
const controls = $("#studio-widgets");
const status = $("#studio-status");
let background = null;
let backgroundSelection = 0;
$("#studio-timezone").value = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function updatePosition(widget, x, y) {
  widget.x = Math.min(239, Math.max(0, Math.round(x)));
  widget.y = Math.min(239, Math.max(0, Math.round(y)));
  widget.element.style.left = `${widget.x / 240 * 100}%`;
  widget.element.style.top = `${widget.y / 240 * 100}%`;
  widget.xInput.value = widget.x;
  widget.yInput.value = widget.y;
}

for (const widget of widgets) {
  const group = document.createElement("div");
  group.className = "studio-widget";
  const checkLabel = document.createElement("label");
  checkLabel.className = "check";
  const check = document.createElement("input");
  check.type = "checkbox";
  check.checked = widget.enabled;
  checkLabel.append(check, ` ${widget.label}`);
  group.append(checkLabel);

  const positions = document.createElement("div");
  positions.className = "studio-position";
  for (const axis of ["x", "y"]) {
    const label = document.createElement("label");
    label.textContent = `${axis.toUpperCase()} `;
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.max = "239";
    input.step = "1";
    input.setAttribute("aria-label", `${widget.label} ${axis.toUpperCase()} position`);
    input.value = widget[axis];
    input.addEventListener("change", () => {
      const value = Number(input.value);
      if (input.value !== "" && Number.isFinite(value)) updatePosition(widget, axis === "x" ? value : widget.x, axis === "y" ? value : widget.y);
      else input.value = widget[axis];
    });
    widget[`${axis}Input`] = input;
    label.append(input);
    positions.append(label);
  }
  group.append(positions);
  if (widget.key !== "clock") {
    for (const [field, title, placeholder] of [["entity", "Home Assistant entity", "sensor.example"], ["attribute", "Attribute (optional)", "message"]]) {
      const label = document.createElement("label");
      label.textContent = title;
      const input = document.createElement("input");
      input.type = "text";
      input.placeholder = placeholder;
      input.setAttribute("aria-label", `${widget.label} ${title}`);
      input.addEventListener("input", () => { widget[field] = input.value.trim(); });
      label.append(input);
      group.append(label);
    }
  }
  const element = document.createElement("button");
  element.type = "button";
  element.className = `preview-widget ${widget.key === "clock" ? "preview-clock" : ""}`;
  element.textContent = widget.sample;
  element.setAttribute("aria-label", `${widget.label}: drag or use arrow keys to move`);
  element.hidden = !widget.enabled;
  widget.element = element;
  preview.append(element);
  controls.append(group);
  updatePosition(widget, widget.x, widget.y);
  check.addEventListener("change", () => { widget.enabled = check.checked; element.hidden = !widget.enabled; });
  element.addEventListener("keydown", (event) => {
    const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!offsets[event.key]) return;
    event.preventDefault();
    const [dx, dy] = offsets[event.key];
    updatePosition(widget, widget.x + dx, widget.y + dy);
  });
  element.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    element.focus();
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = widget.x;
    const originY = widget.y;
    element.setPointerCapture(event.pointerId);
    function move(next) {
      const bounds = preview.getBoundingClientRect();
      updatePosition(widget, originX + (next.clientX - startX) * 240 / bounds.width, originY + (next.clientY - startY) * 240 / bounds.height);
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

$("#studio-background").addEventListener("change", async (event) => {
  const selection = ++backgroundSelection;
  background = null;
  preview.style.backgroundImage = "";
  $("#studio-download-background").disabled = true;
  const file = event.target.files[0];
  if (!file) return;
  try {
    const image = await createImageBitmap(file);
    if (selection !== backgroundSelection) { image.close(); return; }
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 240;
    drawCover(canvas.getContext("2d"), image, image.width, image.height);
    image.close();
    const blob = await new Promise((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Could not encode the background.")), "image/png"));
    if (selection !== backgroundSelection) return;
    background = blob;
    preview.style.backgroundImage = `url(${canvas.toDataURL("image/png")})`;
    $("#studio-download-background").disabled = false;
    status.textContent = "Background ready. Download it alongside the ESPHome configuration.";
  } catch (error) {
    if (selection === backgroundSelection) status.textContent = `Background error: ${error.message}`;
  }
});

$("#studio-download-background").addEventListener("click", () => {
  if (background) download(background, "background.png");
});
$("#studio-export").addEventListener("click", () => {
  try {
    const yaml = makeEsphomeConfig(widgets, !!background, $("#studio-timezone").value.trim());
    download(new Blob([yaml], { type: "text/yaml" }), "holoclock.yaml");
    status.textContent = background ? "Configuration downloaded. Download background.png and put it next to holoclock.yaml." : "Configuration downloaded.";
  } catch (error) {
    status.textContent = error.message;
  }
});
