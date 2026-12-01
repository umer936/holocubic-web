import { ESPLoader, Transport } from "esptool-js";
import SparkMD5 from "spark-md5";
import { APP_ADDRESS, CLOCK_SPIFFS_ADDRESS, CLOCK_SPIFFS_SIZE, PARTITION_ADDRESS, PARTITION_SIZE, validateFirmware, detectPartitionTable } from "./flash.js";
import { makeClockSpiffs } from "./spiffs.js";
import { mediaToMjpeg } from "./media.js";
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
  $("#send-text").disabled = !port || busy;
  $("#send").disabled = !port || busy;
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
remote.forEach((button) => button.addEventListener("click", async () => {
  try { await send(button.dataset.command); }
  catch (error) { append(`\nRemote command failed: ${errorText(error)}\n`); }
}));
$("#clear").addEventListener("click", () => { log.textContent = ""; });
firmware.addEventListener("change", () => { confirm.checked = false; refresh(); });
target.addEventListener("change", () => { confirm.checked = false; refresh(); });
confirm.addEventListener("change", refresh);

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
      const description = { clock: "HoloClock/Fiberpunk", aio: "AIO", unknown: "unknown" }[layout];
      result = `${chip}: ${description} partition layout detected. The layout alone does not identify the installed firmware.`;
      return;
    }
    const expected = operation === "aio-app" ? "aio" : "clock";
    if (layout !== expected) throw new Error(`Partition layout does not match ${expected === "clock" ? "HoloClock" : "AIO"}. No image was written.`);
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
refresh();
