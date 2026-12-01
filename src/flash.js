export const APP_ADDRESS = 0x10000;
export const APP_MAX_SIZE = 0x3d0000;
export const PARTITION_ADDRESS = 0x8000;
export const PARTITION_SIZE = 0x1000;

const COMMON = [
  [1, 2, 0x9000, 0x5000],
  [1, 0, 0xe000, 0x2000]
];
export const CLOCK_SPIFFS_ADDRESS = 0x310000;
export const CLOCK_SPIFFS_SIZE = 0xf0000;
const LAYOUTS = {
  clock: [...COMMON, [0, 0x10, APP_ADDRESS, 0x300000], [1, 0x82, CLOCK_SPIFFS_ADDRESS, CLOCK_SPIFFS_SIZE]],
  aio: [...COMMON, [0, 0x10, APP_ADDRESS, APP_MAX_SIZE], [1, 0x82, 0x3e0000, 0x20000]]
};

export function detectPartitionTable(bytes) {
  if (bytes.length !== PARTITION_SIZE) throw new Error("Could not read the complete partition table.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts = [];
  let end = false;
  for (let offset = 0; offset < bytes.length; offset += 32) {
    const magic = view.getUint16(offset, true);
    if (magic === 0xffff || magic === 0xebeb) { end = true; break; }
    if (magic !== 0x50aa) throw new Error("The partition table is invalid or unreadable.");
    parts.push([bytes[offset + 2], bytes[offset + 3], view.getUint32(offset + 4, true), view.getUint32(offset + 8, true)]);
  }
  if (!end) throw new Error("The partition table is invalid or unreadable.");
  for (const [name, expected] of Object.entries(LAYOUTS)) {
    if (parts.length === expected.length &&
        expected.every((item) => parts.some((part) => item.every((value, i) => value === part[i])))) return name;
  }
  return "unknown";
}

export function validateFirmware(bytes, maxSize = APP_MAX_SIZE) {
  if (bytes.length < 24) throw new Error("The file is too small to be an ESP32 application image.");
  if (bytes.length > maxSize) throw new Error("The image exceeds the selected application partition.");
  if (bytes[0] !== 0xe9) throw new Error("This is not an ESP application image. Select the application .bin, not a merged image.");
  if (bytes[12] !== 0 || bytes[13] !== 0) throw new Error("This image targets a chip other than the original ESP32.");
}
