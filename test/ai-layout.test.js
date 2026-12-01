import test from "node:test";
import assert from "node:assert/strict";
import { generateAiLayout } from "../src/ai-layout.js";

test("requires explicit consent and sends only the requested description", async () => {
  let calls = 0;
  const fetcher = async (url, options) => {
    calls++;
    assert.equal(url, "https://api.openai.com/v1/chat/completions");
    const body = JSON.parse(options.body);
    assert.equal(body.messages[1].content, "Floating stars");
    assert.equal(body.messages.length, 2);
    assert.equal(options.headers.Authorization, "Bearer test-key");
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"clock":{},"timer":{}}' } }] }) };
  };
  await assert.rejects(generateAiLayout({ instructions: "Floating stars", token: "test-key", consent: false, fetcher }), /Confirm/);
  assert.equal(calls, 0);
  assert.deepEqual(await generateAiLayout({ instructions: "Floating stars", token: "test-key", consent: true, fetcher }), { clock: {}, timer: {} });
  assert.equal(calls, 1);
});

test("reports provider failures without echoing provider content", async () => {
  await assert.rejects(generateAiLayout({
    instructions: "simple", token: "test-key", consent: true,
    fetcher: async () => ({ ok: false, status: 401 })
  }), /HTTP 401/);
  await assert.rejects(generateAiLayout({
    instructions: "simple", token: "test-key", consent: true,
    fetcher: async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: "not JSON" } }] }) })
  }), /invalid JSON/);
});
