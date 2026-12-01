import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fetchPrebuiltFirmware } from "../src/prebuilt.js";

const image = new Uint8Array(24);
image[0] = 0xe9;
const hash = createHash("sha256").update(image).digest("hex");

function fetcherFor(handler) {
  const calls = [];
  return {
    calls,
    fetcher: async url => { calls.push(url); return handler(url); }
  };
}
const good = url => url.includes(".sha256")
  ? new Response(hash, { headers: { "content-type": "text/plain" } })
  : new Response(image, { headers: { "content-type": "application/octet-stream" } });

test("local preview falls back when the dev server returns its HTML page", async () => {
  const mock = fetcherFor(url => url.startsWith("/local/")
    ? new Response("<!doctype html>", { headers: { "content-type": "text/html" } })
    : good(url));
  const result = await fetchPrebuiltFirmware("/local/", { fallbackBase: "https://example.test/", fetcher: mock.fetcher });
  assert.deepEqual(result.bytes, image);
  assert.equal(result.usedPublishedFallback, true);
  assert.equal(mock.calls.length, 4);
});

test("unavailable or corrupt downloads fail before flashing", async () => {
  const missing = fetcherFor(() => new Response("<html>", { headers: { "content-type": "text/html" } }));
  await assert.rejects(fetchPrebuiltFirmware("/local/", { fetcher: missing.fetcher }), /unavailable.*nothing was written/);
  const corrupt = fetcherFor(url => url.includes(".sha256") ? new Response("0".repeat(64)) : good(url));
  await assert.rejects(fetchPrebuiltFirmware("/local/", { fallbackBase: "https://example.test/", fetcher: corrupt.fetcher }), /integrity check/);
  assert.equal(corrupt.calls.length, 2);
});

test("uses the supplied deployment revision for both verified downloads", async () => {
  const mock = fetcherFor(good);
  const result = await fetchPrebuiltFirmware("/firmware/", { revision: "abc123", fetcher: mock.fetcher });
  assert.equal(result.usedPublishedFallback, false);
  assert.deepEqual(mock.calls, ["/firmware/holoclock.bin?v=abc123", "/firmware/holoclock.sha256?v=abc123"]);
});
