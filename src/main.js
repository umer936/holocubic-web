import { ESPLoader, Transport } from "esptool-js";
import SparkMD5 from "spark-md5";
import { APP_ADDRESS, CLOCK_SPIFFS_ADDRESS, CLOCK_SPIFFS_SIZE, PARTITION_ADDRESS, PARTITION_SIZE, validateFirmware, detectPartitionTable } from "./flash.js";
import { makeClockSpiffs } from "./spiffs.js";
import { mediaToMjpeg } from "./media.js";
import { makeDeviceImage } from "./device-builder.js";
import "./style.css";
import "./studio.css";
import "./studio.js";

const $ = (selector) => document.querySelector(selector);
const firmware = $("#firmware");
const confirm = $("#confirm");
const target = $("#target");
const flash = $("#flash");
const inspect = $("#inspect");
const connect = $("#connect");
const disconnect = $("#disconnect");
const log = $("#log");
const status = $("#flash-status");
const progress = $("#progress");
const remote = [...document.querySelectorAll("[data-command]")];
const supported = window.isSecureContext && "serial" in navigator;
let port = null;
let reader = null;
let readTask = null;
let busy = false;
let closing = false;

$("#compatibility").textContent = supported
  ? "Web Serial is available. Select the USB serial port when prompted; Firefox may ask you to install a site-permission add-on."
  : "USB connection and flashing require Web Serial over HTTPS or localhost. Try Chrome, Edge, or desktop Firefox 151 or newer. The builders do not require Web Serial.";

function refresh() {
  flash.disabled = !supported || busy || !!port || !firmware.files.length || !confirm.checked;
  inspect.disabled = !supported || busy || !!port;
  connect.disabled = !supported || busy || !!port;
  disconnect.disabled = !port || busy;
  firmware.disabled = busy || !!port;
  target.disabled = busy || !!port;
  $("#ch340-only").disabled = busy || !!port;
  confirm.disabled = busy || !!port;
  $("#device-confirm").disabled = busy || !!port;
  $("#device-install").disabled = !supported || busy || !!port || !$("#device-confirm").checked;
  $("#send-text").disabled = !port || busy;
  $("#send").disabled = !port || busy;
  $("#sync-time").disabled = !port || busy;
  remote.forEach((button) => { button.disabled = !port || busy; });
  $("#connection").textContent = port ? "CONNECTED" : "DISCONNECTED";
}

function append(text) {
  log.textContent = (log.textContent + text).slice(-100000);
  log.scrollTop = log.scrollHeight;
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error);
}

function requestDevice() {
  return navigator.serial.requestPort($("#ch340-only").checked
    ? { filters: [{ usbVendorId: 0x1a86, usbProductId: 0x7523 }] }
    : {});
}

function deviceLabel(selected) {
  const { usbVendorId, usbProductId } = selected.getInfo();
  return usbVendorId === 0x1a86 && usbProductId === 0x7523 ? "CH340 USB serial adapter" : "USB serial device";
}

async function closeSerial() {
  closing = true;
  try {
    if (reader) await reader.cancel();
    if (readTask) await readTask;
    if (port) await port.close();
  } finally {
    reader = null;
    readTask = null;
    port = null;
    closing = false;
    refresh();
  }
}

async function readSerial() {
  const decoder = new TextDecoder();
  try {
    while (port?.readable && !closing) {
      reader = port.readable.getReader();
      try {
        while (!closing) {
          const { value, done } = await reader.read();
          if (done) break;
          append(decoder.decode(value, { stream: true }));
        }
      } finally {
        reader.releaseLock();
        reader = null;
      }
    }
    append(decoder.decode());
  } catch (error) {
    if (!closing) append(`\nSerial error: ${errorText(error)}\n`);
  }
  if (!closing && port) {
    try { await port.close(); } catch (error) { append(`\nClose error: ${errorText(error)}\n`); }
    port = null;
    refresh();
    append("\nSerial disconnected.\n");
  }
}

connect.addEventListener("click", async () => {
  busy = true;
  refresh();
  try {
    const selected = await requestDevice();
    await selected.open({ baudRate: 115200 });
    port = selected;
    append(`${deviceLabel(selected)} connected at 115200 baud.\n`);
    readTask = readSerial();
  } catch (error) {
    append(`Connection failed: ${errorText(error)}\n`);
  } finally {
    busy = false;
    refresh();
  }
});

disconnect.addEventListener("click", async () => {
  busy = true;
  refresh();
  try { await closeSerial(); append("\nSerial disconnected.\n"); }
  catch (error) { append(`\nDisconnect failed: ${errorText(error)}\n`); }
  finally { busy = false; refresh(); }
});

async function send(data) {
  if (!port?.writable) throw new Error("Serial port is not writable.");
  const writer = port.writable.getWriter();
  try { await writer.write(new TextEncoder().encode(data)); }
  finally { writer.releaseLock(); }
}

$("#send-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = $("#send-text");
  try { await send(`${input.value}\n`); input.value = ""; }
  catch (error) { append(`\nSend failed: ${errorText(error)}\n`); }
});
$("#sync-time").addEventListener("click", async () => {
  try { await send(`TIME ${Math.floor(Date.now() / 1000)}\n`); }
  catch (error) { append(`\nTime sync failed: ${errorText(error)}\n`); }
});
remote.forEach((button) => button.addEventListener("click", async () => {
  try { await send(button.dataset.command); }
  catch (error) { append(`\nRemote command failed: ${errorText(error)}\n`); }
}));
$("#clear").addEventListener("click", () => { log.textContent = ""; });
firmware.addEventListener("change", () => { confirm.checked = false; refresh(); });
target.addEventListener("change", () => { confirm.checked = false; refresh(); });
confirm.addEventListener("change", refresh);
$("#device-confirm").addEventListener("change", refresh);

$("#build-spiffs").addEventListener("click", async () => {
  const button = $("#build-spiffs");
  const output = $("#build-status");
  button.disabled = true;
  try {
    const selected = [...$("#animations").files];
    if (!selected.length) throw new Error("Choose an image, video, or MJPEG file.");
    let files;
    if (selected.every((file) => file.name.endsWith(".mjpeg"))) {
      if (selected.reduce((sum, file) => sum + file.size, 0) > CLOCK_SPIFFS_SIZE) throw new Error("The animations exceed the HoloClock SPIFFS partition size.");
      files = await Promise.all(selected.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })));
    } else {
      if (selected.length !== 1) throw new Error("Choose one image or video, or select only MJPEG files.");
      const data = await mediaToMjpeg(selected[0], {
        fps: Number($("#media-fps").value), seconds: Number($("#media-seconds").value),
        quality: Number($("#media-quality").value),
        onProgress: (done, total) => { output.textContent = `Converting frame ${done} of ${total}…`; }
      });
      files = [{ name: "animation.mjpeg", data }];
    }
    const image = makeClockSpiffs(files);
    const url = URL.createObjectURL(new Blob([image], { type: "application/octet-stream" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "holoclock-spiffs.bin";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    output.textContent = `Built ${image.length.toLocaleString()} bytes. Verify on your device before relying on it.`;
  } catch (error) {
    output.textContent = `Could not build image: ${errorText(error)}`;
  } finally { button.disabled = false; }
});

async function deviceOperation(write) {
  // Request the port before awaiting file I/O to retain the browser's user activation.
  busy = true;
  refresh();
  let transport;
  let loader;
  let connected = false;
  let result = "";
  try {
    const selected = await requestDevice();
    let bytes;
    const operation = target.value;
    if (write) {
      bytes = new Uint8Array(await firmware.files[0].arrayBuffer());
      if (operation === "clock-spiffs") {
        if (bytes.length !== CLOCK_SPIFFS_SIZE) throw new Error("HoloClock SPIFFS images must be exactly 0xF0000 bytes.");
      } else {
        validateFirmware(bytes, operation === "clock-app" ? 0x300000 : undefined);
      }
    }
    status.textContent = "Connecting to the ESP32 bootloader...";
    progress.value = 0;
    transport = new Transport(selected, true);
    loader = new ESPLoader({
      transport,
      baudrate: 115200,
      terminal: { clean() {}, write: append, writeLine: (text) => append(`${text}\n`) }
    });
    const chip = await loader.main();
    connected = true;
    if (loader.chip.CHIP_NAME !== "ESP32") throw new Error(`Detected ${chip}; this tool only supports the original ESP32.`);
    if (!loader.IS_STUB) throw new Error("This device does not support the partition read needed for a safe update.");
    status.textContent = "Reading and checking the partition table...";
    const partitions = await loader.readFlash(PARTITION_ADDRESS, PARTITION_SIZE);
    // esptool-js leaves the stub's trailing binary MD5 frame in the transport.
    const digest = await transport.read(5000);
    if (!(digest instanceof Uint8Array) || digest.length !== 16 ||
        [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("") !== SparkMD5.ArrayBuffer.hash(partitions)) {
      throw new Error("Partition table read verification failed.");
    }
    const layout = detectPartitionTable(partitions);
    if (!write) {
      const description = { clock: "HoloClock-compatible", aio: "HoloCubic AIO-compatible", unknown: "unknown" }[layout];
      result = `${chip}: ${description} partition layout detected. The layout alone does not identify the installed firmware.`;
      return;
    }
    const expected = operation === "aio-app" ? "aio" : "clock";
    if (layout !== expected) throw new Error(`Partition layout does not match ${expected === "clock" ? "HoloClock" : "HoloCubic AIO"}. No image was written.`);
    status.textContent = "Writing firmware. Do not disconnect the device.";
    await loader.writeFlash({
      fileArray: [{ data: bytes, address: operation === "clock-spiffs" ? CLOCK_SPIFFS_ADDRESS : APP_ADDRESS }],
      flashMode: "keep", flashFreq: "keep", flashSize: "detect",
      eraseAll: false, compress: true,
      calculateMD5Hash: (data) => SparkMD5.ArrayBuffer.hash(data),
      reportProgress: (_index, written, total) => { progress.value = total ? (written / total) * 100 : 0; }
    });
    result = "Image written and verified.";
    confirm.checked = false;
  } catch (error) {
    result = `${write ? "Flash" : "Inspection"} failed: ${errorText(error)}${write ? " If writing started, the device may need reflashing." : ""}`;
  } finally {
    if (connected) {
      try { await loader.after("hard_reset"); }
      catch (error) { result += ` Reset failed: ${errorText(error)}`; }
    }
    if (transport) {
      try { await transport.disconnect(); }
      catch (error) { result += ` Port close failed: ${errorText(error)}`; }
    }
    status.textContent = result;
    busy = false;
    refresh();
  }
}
inspect.addEventListener("click", () => deviceOperation(false));
flash.addEventListener("click", () => deviceOperation(true));

async function setDeviceTime(selected) {
  await new Promise((resolve) => setTimeout(resolve, 2000));
  await selected.open({ baudRate: 115200 });
  let reader;
  try {
    const writer = selected.writable.getWriter();
    try { await writer.write(new TextEncoder().encode(`TIME ${Math.floor(Date.now() / 1000)}\n`)); }
    finally { writer.releaseLock(); }
    reader = selected.readable.getReader();
    let response = "";
    const timeout = setTimeout(() => reader.cancel(), 6000);
    try {
      while (!response.includes("TIME OK")) {
        const { value, done } = await reader.read();
        if (done) throw new Error("The device did not acknowledge the time.");
        response = (response + new TextDecoder().decode(value)).slice(-1024);
      }
    } finally { clearTimeout(timeout); }
  } finally {
    if (reader) { await reader.cancel(); reader.releaseLock(); }
    await selected.close();
  }
}

$("#device-install").addEventListener("click", async () => {
  busy = true;
  refresh();
  const output = $("#device-status");
  const installProgress = $("#device-progress");
  let transport, loader, connected = false, written = false, selected;
  let result = "";
  try {
    selected = await requestDevice();
    output.textContent = "Building settings locally and checking the firmware...";
    installProgress.value = 0;
    const image = makeDeviceImage();
    const base = `${import.meta.env.BASE_URL}firmware/`;
    const revision = import.meta.env.VITE_FIRMWARE_REVISION;
    const suffix = revision ? `?v=${encodeURIComponent(revision)}` : "";
    const [binaryResponse, hashResponse] = await Promise.all([fetch(`${base}holoclock.bin${suffix}`), fetch(`${base}holoclock.sha256${suffix}`)]);
    if (!binaryResponse.ok || !hashResponse.ok) throw new Error("Prebuilt firmware is unavailable. Use the published website after its firmware build completes.");
    const bytes = new Uint8Array(await binaryResponse.arrayBuffer());
    validateFirmware(bytes, 0x300000);
    const expectedHash = (await hashResponse.text()).trim();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const actualHash = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    if (!/^[0-9a-f]{64}$/.test(expectedHash) || expectedHash !== actualHash) throw new Error("Firmware integrity check failed; nothing was written.");
    output.textContent = "Connecting and checking the device...";
    transport = new Transport(selected, true);
    loader = new ESPLoader({ transport, baudrate: 115200,
      terminal: { clean() {}, write: append, writeLine: (text) => append(`${text}\n`) } });
    const chip = await loader.main();
    connected = true;
    if (loader.chip.CHIP_NAME !== "ESP32") throw new Error(`Detected ${chip}; an original ESP32 is required.`);
    if (await loader.detectFlashSize() !== "4MB") throw new Error("This firmware requires a 4 MB ESP32 flash chip.");
    if (!loader.IS_STUB) throw new Error("The device does not support a safe partition read.");
    const partitions = await loader.readFlash(PARTITION_ADDRESS, PARTITION_SIZE);
    const md5 = await transport.read(5000);
    if (!(md5 instanceof Uint8Array) || md5.length !== 16 ||
        [...md5].map((byte) => byte.toString(16).padStart(2, "0")).join("") !== SparkMD5.ArrayBuffer.hash(partitions)) {
      throw new Error("Partition table read verification failed.");
    }
    if (detectPartitionTable(partitions) !== "clock") throw new Error("This device does not have the required HoloClock partition layout. Nothing was written.");
    output.textContent = "Installing firmware and settings. Do not disconnect the device.";
    await loader.writeFlash({
      fileArray: [{ data: bytes, address: APP_ADDRESS }, { data: image, address: CLOCK_SPIFFS_ADDRESS }],
      flashMode: "keep", flashFreq: "keep", flashSize: "detect", eraseAll: false, compress: true,
      calculateMD5Hash: (data) => SparkMD5.ArrayBuffer.hash(data),
      reportProgress: (index, count, total) => {
        const weight = index === 0 ? bytes.length : image.length;
        installProgress.value = ((index === 0 ? 0 : bytes.length) + (total ? count / total * weight : 0)) / (bytes.length + image.length) * 100;
      }
    });
    written = true;
    $("#device-confirm").checked = false;
    result = "Firmware and settings written and verified.";
  } catch (error) {
    result = `Install failed: ${errorText(error)}${connected ? " If writing started, recovery may be necessary." : ""}`;
  } finally {
    if (connected) {
      try { await loader.after("hard_reset"); }
      catch (error) { result += ` Reset failed: ${errorText(error)}.`; written = false; }
    }
    if (transport) {
      try { await transport.disconnect(); }
      catch (error) { result += ` Port close failed: ${errorText(error)}.`; written = false; }
    }
    if (written) {
      try { await setDeviceTime(selected); result += " Clock synchronized from this computer."; }
      catch (error) { result += ` Clock synchronization failed: ${errorText(error)}. Wi-Fi can synchronize it later.`; }
    }
    output.textContent = result;
    busy = false;
    refresh();
  }
});
refresh();
