export const APP_ADDRESS = 0x10000;
export const APP_MAX_SIZE = 0x3d0000;

export function validateFirmware(bytes) {
  if (bytes.length < 24) throw new Error("The file is too small to be an ESP32 application image.");
  if (bytes.length > APP_MAX_SIZE) throw new Error("The image exceeds the current HoloCubic application partition.");
  if (bytes[0] !== 0xe9) throw new Error("This is not an ESP application image. Select the application .bin, not a merged image.");
  if (bytes[12] !== 0 || bytes[13] !== 0) throw new Error("This image targets a chip other than the original ESP32.");
}
