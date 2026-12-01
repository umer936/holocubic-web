import { layoutPrompt } from "./layout-suggestions.js";

export async function generateAiLayout({ instructions, token, consent, fetcher = fetch, signal }) {
  if (!consent) throw new Error("Confirm that you want to send your description to OpenAI.");
  if (typeof instructions !== "string" || !instructions.trim() || instructions.length > 1000) {
    throw new Error("Enter a description of up to 1,000 characters.");
  }
  if (typeof token !== "string" || !token.trim() || token.length > 512 || /[^\x21-\x7e]/.test(token)) {
    throw new Error("Enter a valid OpenAI API key.");
  }
  const response = await fetcher("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: layoutPrompt() },
        { role: "user", content: instructions.trim() }
      ]
    }),
    signal
  });
  if (!response.ok) throw new Error(`OpenAI request failed (HTTP ${response.status}).`);
  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || text.length > 4000) throw new Error("OpenAI returned an invalid layout.");
  try { return JSON.parse(text); }
  catch { throw new Error("OpenAI returned invalid JSON."); }
}
