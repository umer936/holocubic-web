import { test } from "node:test";
import { strict as assert } from "node:assert";
import { APP_ADDRESS, APP_MAX_SIZE, validateFirmware } from "../src/flash.js";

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
