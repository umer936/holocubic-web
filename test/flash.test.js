import { test } from "node:test";
import { strict as assert } from "node:assert";
import { APP_ADDRESS, APP_MAX_SIZE, PARTITION_SIZE, validateFirmware, detectPartitionTable } from "../src/flash.js";

function image(size = 24) {
  const data = new Uint8Array(size);
  data[0] = 0xe9;
  return data;
}

test("accepts an ESP32 application image within the application slot", () => {
  assert.equal(APP_ADDRESS, 0x10000);
  assert.doesNotThrow(() => validateFirmware(image(APP_MAX_SIZE)));
});

test("rejects short, oversized, invalid and other-chip images", () => {
  assert.throws(() => validateFirmware(image(23)), /too small/);
  assert.throws(() => validateFirmware(image(APP_MAX_SIZE + 1)), /exceeds/);
  assert.throws(() => validateFirmware(new Uint8Array(24)), /not an ESP/);
  const other = image(); other[12] = 2;
  assert.throws(() => validateFirmware(other), /other than/);
});

function table(appSize = APP_MAX_SIZE, spiffsAddress = 0x3e0000, spiffsSize = 0x20000) {
  const bytes = new Uint8Array(PARTITION_SIZE).fill(0xff);
  const view = new DataView(bytes.buffer);
  const parts = [[1, 2, 0x9000, 0x5000], [1, 0, 0xe000, 0x2000],
    [0, 0x10, APP_ADDRESS, appSize], [1, 0x82, spiffsAddress, spiffsSize]];
  parts.forEach(([type, subtype, offset, size], i) => {
    const pos = i * 32;
    view.setUint16(pos, 0x50aa, true);
    view.setUint8(pos + 2, type);
    view.setUint8(pos + 3, subtype);
    view.setUint32(pos + 4, offset, true);
    view.setUint32(pos + 8, size, true);
  });
  return bytes;
}

test("distinguishes AIO and HoloClock layouts and rejects malformed tables", () => {
  assert.equal(detectPartitionTable(table()), "aio");
  assert.equal(detectPartitionTable(table(0x300000, 0x310000, 0xf0000)), "clock");
  assert.equal(detectPartitionTable(table(0x200000, 0x210000, 0xf0000)), "unknown");
  assert.throws(() => detectPartitionTable(new Uint8Array(10)), /complete/);
  const bad = table(); bad[0] = 0;
  assert.throws(() => detectPartitionTable(bad), /invalid/);
});
