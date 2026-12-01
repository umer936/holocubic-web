import { validateSettings } from "./device-settings.js";

export function layoutPrompt() {
  return `Design a layout for a 240x240 pixel HoloClock display. Return only JSON in this exact shape:
{"clock":{"x":16,"y":16,"format24":true,"showSeconds":false,"showAmPm":false},"timer":{"x":16,"y":80},"effect":"keep"}
Effect must be one of "keep", "stars", "orbit", or "pulse". An effect other than "keep" replaces the background. Use integer pixel coordinates. Clock y must be 0–208. Timer x must be 0–42 and y 0–216. Clock characters are 24 pixels wide unless the chosen format exceeds 10 characters, then they are 18 pixels wide. Include 5 characters for HH:MM, 3 more for seconds, and 3 more for AM/PM in 12-hour format. Ensure the entire clock fits within 240 pixels. Keep the two items apart. Choose a clean, floating-looking composition. Do not include any other fields.`;
}

export function applyLayoutSuggestion(settings, suggestion) {
  const exactKeys = (value, keys) => value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
  if ((!exactKeys(suggestion, ["clock", "timer"]) && !exactKeys(suggestion, ["clock", "timer", "effect"])) ||
      (suggestion.effect !== undefined && !["keep", "stars", "orbit", "pulse"].includes(suggestion.effect)) ||
      !exactKeys(suggestion.clock, ["x", "y", "format24", "showSeconds", "showAmPm"]) ||
      !exactKeys(suggestion.timer, ["x", "y"])) {
    throw new Error("The suggestion must contain only the requested clock and timer fields.");
  }
  return validateSettings({
    ...settings,
    clock: { ...settings.clock, ...suggestion.clock },
    timer: { ...settings.timer, ...suggestion.timer }
  });
}
