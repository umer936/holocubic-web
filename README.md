# HoloCubic Web

A browser-first companion for [HoloCubic AIO Enhanced](https://github.com/umer936/HoloCubic-AIO-Enhanced): update an existing device's application firmware, use a serial console, and send remote-control commands.

## Run locally

Install Node.js 20.19+ or 22.12+, then run:

```sh
npm install
npm run dev
```

Open the displayed localhost URL in Chrome or Edge on Windows or Linux. Web Serial requires a secure context (HTTPS or localhost), browser permission, and OS permission to access the USB serial device. Linux users may need to join their distribution's serial-port access group and log in again. Close other serial tools before connecting. Hardware has not yet been validated.

## Firmware updates

Download the **application** `.bin` from a release matching your device and its existing partition table. The tool writes it at `0x10000`, rejects files larger than the current upstream `0x3D0000` app slot, checks the ESP32 image header, verifies the device's partition table, and asks for confirmation. The **Inspect device layout** button performs the same read-only partition check without flashing; it resets the device. It does not erase the entire flash. Writing erases the sectors occupied by the image; disconnecting or flashing incompatible firmware can leave the device unbootable. Back up important data first. These checks cannot establish firmware provenance or compatibility; verify the release checksums independently.

This is **not** a first-install, firmware-conversion, or recovery flasher: it does not write bootloader, partition table, or boot selector. A device running Fiberpunk or another non-AIO firmware cannot be assumed to have a compatible partition table. The [current upstream partition table](https://github.com/umer936/HoloCubic-AIO-Enhanced/blob/main/AIO_Firmware_PIO/partitions-no-ota.csv) is single-slot; an older [release-binary note](https://github.com/umer936/HoloCubic-AIO-Enhanced/blob/main/dist/README.md) describes a different layout. Use the desktop tool and the instructions for your exact release for first installation and recovery. No release binaries are downloaded automatically.

For example, the upstream v3.5.0 release's checksum-verified `partitions.bin` describes a `0x300000` app slot and SPIFFS at `0x310000`, while that release's firmware source specifies a `0x3D0000` app slot and SPIFFS at `0x3E0000`. Do not use that binary as a matching first-install partition table without resolving the discrepancy.

## Scope and limitations

The console uses 115200 baud and remote buttons send the [AIO firmware serial commands](https://github.com/umer936/HoloCubic-AIO-Enhanced/blob/main/AIO_Firmware_PIO/src/HoloCubic_AIO.cpp). Other firmware may not understand them. Disconnect the console before flashing. The AIO device's existing web interface remains the way to change settings. The desktop tool remains the fallback for file management, media conversion, first-time flashing, and other features; this project does not claim parity.

Run `npm test` for validation tests and `npm run build` for a production bundle. Device flashing, verification, reset, and serial controls still require real hardware testing.
