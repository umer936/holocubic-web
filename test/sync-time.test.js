import test from "node:test";
import assert from "node:assert/strict";
import { syncDeviceTime } from "../src/sync-time.js";

function fakePort(ackAfter) {
  let count = 0, closed = false, controller;
  const port = {
    async open() {
      this.readable = new ReadableStream({ start(c) { controller = c; } });
      this.writable = new WritableStream({
        write(bytes) {
          assert.match(new TextDecoder().decode(bytes), /^TIME \d+\n$/);
          if (++count === ackAfter) controller.enqueue(new TextEncoder().encode("TIME OK\n"));
        }
      });
    },
    async setSignals(signals) { assert.deepEqual(signals, { dataTerminalReady: false, requestToSend: false }); },
    async close() { closed = true; }
  };
  return { port, count: () => count, closed: () => closed };
}

test("retries time synchronization while the device is starting", async () => {
  const fake = fakePort(2);
  await syncDeviceTime(fake.port, { retryMs: 10, timeoutMs: 200 });
  assert.equal(fake.count(), 2);
  assert.equal(fake.closed(), true);
});

test("reports a missing acknowledgment and closes the port", async () => {
  const fake = fakePort(Infinity);
  await assert.rejects(syncDeviceTime(fake.port, { retryMs: 10, timeoutMs: 50 }), /did not acknowledge/);
  assert.equal(fake.closed(), true);
});
