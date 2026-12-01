import { test } from "node:test";
import { strict as assert } from "node:assert";
import { SPIFFS } from "partitions-tool-esp";
import { makeClockSpiffs } from "../src/spiffs.js";
import { CLOCK_SPIFFS_SIZE } from "../src/flash.js";

test("builds a HoloClock-sized SPIFFS containing the selected animation", () => {
  const data = Uint8Array.from([0xff, 0xd8, 1, 2, 0xff, 0xd9]);
  const image = makeClockSpiffs([{ name: "loop.mjpeg", data }]);
  assert.equal(image.length, CLOCK_SPIFFS_SIZE);
  const parsed = SPIFFS.parse(image, { pageSize: 256, objNameLen: 32, metaLen: 4 });
  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.files[0].path, "/loop.mjpeg");
  assert.deepEqual(parsed.files[0].content, data);
});

test("rejects invalid animation names and data", () => {
  assert.throws(() => makeClockSpiffs([]), /at least one/);
  assert.throws(() => makeClockSpiffs([{ name: "../a.mjpeg", data: new Uint8Array() }]), /names/);
  assert.throws(() => makeClockSpiffs([{ name: "a.mjpeg", data: new Uint8Array() }]), /recognizable/);
});
