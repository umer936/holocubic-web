import { validateFirmware } from "./flash.js";

export async function fetchPrebuiltFirmware(base, { revision = "", fallbackBase = "", fetcher = fetch } = {}) {
  const suffix = revision ? `?v=${encodeURIComponent(revision)}` : "";
  const download = async (url, query) => {
    const [binary, checksum] = await Promise.all([
      fetcher(`${url}holoclock.bin${query}`),
      fetcher(`${url}holoclock.sha256${query}`)
    ]);
    if (!binary.ok || !checksum.ok ||
        binary.headers.get("content-type")?.includes("text/html") ||
        checksum.headers.get("content-type")?.includes("text/html")) return null;
    return { binary, checksum };
  };
  let response = await download(base, suffix);
  let usedPublishedFallback = false;
  if (!response && fallbackBase) {
    response = await download(fallbackBase, "");
    usedPublishedFallback = true;
  }
  if (!response) throw new Error("The firmware download is unavailable. Open the published site and try again; nothing was written.");
  const bytes = new Uint8Array(await response.binary.arrayBuffer());
  const expected = (await response.checksum.text()).trim();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const actual = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (!/^[0-9a-f]{64}$/.test(expected) || expected !== actual) {
    throw new Error("The firmware download failed its integrity check. Try again; nothing was written.");
  }
  try { validateFirmware(bytes, 0x300000); }
  catch { throw new Error("The firmware download is invalid. Open the published site and try again; nothing was written."); }
  return { bytes, usedPublishedFallback };
}
