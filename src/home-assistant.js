export function validateHomeAssistant(value, wifi) {
  if (!value?.enabled) return null;
  const { url, token, ca, entity } = value;
  let base;
  try { base = new URL(url); } catch { throw new Error("Enter a valid HTTPS Home Assistant URL."); }
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash ||
      base.pathname !== "/" || url.length > 200) {
    throw new Error("Use an HTTPS Home Assistant origin without a path, credentials, query, or fragment.");
  }
  if (!wifi?.ssid) throw new Error("Home Assistant needs Wi-Fi.");
  if (typeof entity !== "string" || entity.length > 64 || !/^[a-z0-9_]+\.[a-z0-9_]+$/.test(entity)) {
    throw new Error("Enter a valid Home Assistant entity ID, such as sensor.temperature.");
  }
  if (typeof token !== "string" || token.length < 1 || token.length > 512 || /[^\x21-\x7e]/.test(token)) {
    throw new Error("Enter a valid Home Assistant access token.");
  }
  if (typeof ca !== "string" || new TextEncoder().encode(ca).length > 4096 ||
      !/^-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----\s*$/.test(ca)) {
    throw new Error("Enter the PEM certificate authority used to verify Home Assistant.");
  }
  return { url: base.origin, entity, token, ca: ca.trim() + "\n" };
}
