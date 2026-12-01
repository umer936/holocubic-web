import { CLOCK_SPIFFS_SIZE } from "./flash.js";

function eventOnce(element, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error(`Timed out while loading media (${event}).`)), 15000);
    function done(error) {
      clearTimeout(timer);
      element.removeEventListener(event, success);
      element.removeEventListener("error", failure);
      error ? reject(error) : resolve();
    }
    function success() { done(); }
    function failure() { done(new Error("Your browser could not decode this media file.")); }
    element.addEventListener(event, success, { once: true });
    element.addEventListener("error", failure, { once: true });
  });
}

function jpeg(canvas, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error("Could not encode a JPEG frame.")),
    "image/jpeg", quality
  ));
}

export function drawCover(context, source, width, height) {
  const scale = Math.max(240 / width, 240 / height);
  context.fillStyle = "#000";
  context.fillRect(0, 0, 240, 240);
  context.drawImage(source, (240 - width * scale) / 2, (240 - height * scale) / 2, width * scale, height * scale);
}

export async function mediaToMjpeg(file, { fps = 6, seconds = 5, quality = 0.55, onProgress = () => {} } = {}) {
  if (!Number.isInteger(fps) || fps < 1 || fps > 12 || !Number.isInteger(seconds) || seconds < 1 || seconds > 10 ||
      !Number.isFinite(quality) || quality < 0.2 || quality > 0.9) {
    throw new Error("Use 1–12 frames per second, 1–10 seconds, and JPEG quality between 0.2 and 0.9.");
  }
  const isImage = file.type.startsWith("image/");
  if (!isImage && !file.type.startsWith("video/")) throw new Error("Select an image, browser-supported video, or .mjpeg file.");
  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 240;
  const ctx = canvas.getContext("2d");
  if (!ctx) { URL.revokeObjectURL(url); throw new Error("Canvas is unavailable in this browser."); }
  const source = document.createElement(isImage ? "img" : "video");
  try {
    if (!isImage) { source.muted = true; source.preload = "auto"; }
    const ready = eventOnce(source, isImage ? "load" : "loadeddata");
    source.src = url;
    await ready;
    const width = isImage ? source.naturalWidth : source.videoWidth;
    const height = isImage ? source.naturalHeight : source.videoHeight;
    if (!width || !height || (!isImage && !Number.isFinite(source.duration))) throw new Error("Media dimensions or duration are unavailable.");
    const count = isImage ? 1 : Math.max(1, Math.ceil(Math.min(seconds, source.duration) * fps));
    const chunks = [];
    let total = 0;
    for (let i = 0; i < count; i++) {
      if (!isImage && i > 0) {
        const seeked = eventOnce(source, "seeked");
        source.currentTime = Math.min(i / fps, Math.max(0, source.duration - 0.001));
        await seeked;
      }
      drawCover(ctx, source, width, height);
      const frame = await jpeg(canvas, quality);
      if (frame.size >= 10000) throw new Error("A JPEG frame exceeds the HoloClock decoder's 9,999-byte limit. Lower the quality or use a simpler image.");
      total += frame.size;
      if (total > CLOCK_SPIFFS_SIZE) throw new Error("The converted animation is too large. Lower the duration, frame rate, or quality.");
      chunks.push(frame);
      onProgress(i + 1, count);
    }
    return new Uint8Array(await new Blob(chunks).arrayBuffer());
  } finally {
    source.removeAttribute("src");
    if (!isImage) source.load();
    URL.revokeObjectURL(url);
  }
}
