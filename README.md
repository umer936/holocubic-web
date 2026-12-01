# HoloCubic Web

A browser-first companion for [Fiberpunk HoloClock](https://github.com/fiberpunk1/HoloClock) and [HoloCubic AIO Enhanced](https://github.com/umer936/HoloCubic-AIO-Enhanced): inspect a device, update compatible images, build HoloClock animation images, and use a serial console.

## Run locally

Install Node.js 20.19+ or 22.12+, then run:

```sh
npm install
npm run dev
```

Open the displayed localhost URL in Chrome or Edge on Windows or Linux. Web Serial requires a secure context (HTTPS or localhost), browser permission, and OS permission to access the USB serial device. Linux users may need to join their distribution's serial-port access group and log in again. Close other serial tools before connecting. The optional CH340 filter makes the browser picker shorter; turn it off if your adapter is different. Browsers do not expose operating-system COM or tty names to the page.

## Firmware updates

Select the firmware family and image type that matches your existing installation. HoloClock application images go at `0x10000` (maximum `0x300000` bytes); HoloClock SPIFFS images go at `0x310000` and must be exactly `0xF0000` bytes. AIO application images go at `0x10000` (maximum `0x3D0000` bytes). Application files are checked for an ESP32 image header; SPIFFS file size alone does not establish that its contents are valid. The device's partition table is read and verified before writing, and the selected family must match. **Inspect device layout** performs the read-only check without flashing; it resets the device. Partition layout does not prove which firmware is installed.

Writing erases the sectors occupied by the image. A SPIFFS update replaces all existing animations; disconnecting or flashing incompatible firmware can leave the device unbootable. Back up important data first. These checks cannot establish provenance or compatibility; verify release checksums independently when available.

This is **not** a first-install, firmware-conversion, or recovery flasher: it does not write bootloader, partition table, or boot selector. A device running Fiberpunk or another non-AIO firmware cannot be assumed to have a compatible partition table. The [current upstream partition table](https://github.com/umer936/HoloCubic-AIO-Enhanced/blob/main/AIO_Firmware_PIO/partitions-no-ota.csv) is single-slot; an older [release-binary note](https://github.com/umer936/HoloCubic-AIO-Enhanced/blob/main/dist/README.md) describes a different layout. Use the desktop tool and the instructions for your exact release for first installation and recovery. No release binaries are downloaded automatically.

For example, the upstream v3.5.0 release's checksum-verified `partitions.bin` describes a `0x300000` app slot and SPIFFS at `0x310000`, while that release's firmware source specifies a `0x3D0000` app slot and SPIFFS at `0x3E0000`. Do not use that binary as a matching first-install partition table without resolving the discrepancy.

## Scope and limitations

The animation builder creates a `0xF0000`-byte SPIFFS image locally from MJPEG files or converts one image or browser-supported video into MJPEG frames. Videos are cropped to 240×240 and limited to the first 1–10 seconds; lower frame rate, duration, or quality if the image is too large. Converted JPEG frames must each fit the firmware's 9,999-byte decoder limit. MJPEG contains no timing metadata: the sampling rate controls how many frames are captured, not device playback speed. Animated images use their first frame. HoloClock scans its SPIFFS root for lowercase `.mjpeg` files; filenames must use ASCII letters, numbers, underscores, or hyphens and be at most 29 characters. The image was checked using Arduino's `mkspiffs`, but playback and flashing generated images have not yet been tested on hardware.

The console uses 115200 baud and remote buttons send the [AIO firmware serial commands](https://github.com/umer936/HoloCubic-AIO-Enhanced/blob/main/AIO_Firmware_PIO/src/HoloCubic_AIO.cpp); stock HoloClock does not implement them. HoloClock firmware may print Wi-Fi credentials to serial, so review logs before sharing. Disconnect the console before flashing. Home Assistant, ESPHome, live calendars, file management, media conversion, and first-time flashing are not yet implemented. Live integrations require firmware support; an animation image alone cannot provide them.

Run `npm test` for validation tests and `npm run build` for a production bundle. Partition inspection has been tested on an ESP32-PICO-D4 with the HoloClock layout; writing images and playback still need real hardware testing.
