import { SPIFFS, createDir, createFile } from "partitions-tool-esp";
import { CLOCK_SPIFFS_SIZE } from "./flash.js";

export function makeClockSpiffs(files) {
  if (!files.length) throw new Error("Choose at least one .mjpeg animation.");
  if (files.reduce((total, file) => total + file.data.length, 0) > CLOCK_SPIFFS_SIZE) {
    throw new Error("The animations exceed the HoloClock SPIFFS partition size.");
  }
  const names = new Set();
  const entries = files.map(({ name, data }) => {
    if (!/^[a-zA-Z0-9_-]{1,23}\.mjpeg$/.test(name)) {
      throw new Error("Use unique .mjpeg names of up to 30 ASCII letters, numbers, underscores, or hyphens.");
    }
    if (names.has(name)) throw new Error(`Duplicate filename: ${name}`);
    names.add(name);
    if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8 || data.at(-2) !== 0xff || data.at(-1) !== 0xd9) {
      throw new Error(`${name} is not a recognizable MJPEG stream.`);
    }
    return createFile(name, data);
  });
  return SPIFFS.generate({
    imageSize: CLOCK_SPIFFS_SIZE, pageSize: 256, objNameLen: 32, metaLen: 4,
    useMagic: true, useMagicLength: true, source: createDir("root", entries)
  });
}
