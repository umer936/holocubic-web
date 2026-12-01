# HoloCubic Web

A browser-first companion for [Fiberpunk HoloClock](https://github.com/fiberpunk1/HoloClock) and [HoloCubic AIO Enhanced](https://github.com/umer936/HoloCubic-AIO-Enhanced): inspect a device, update compatible images, build HoloClock animation images, and use a serial console.

Use the [hosted site](https://umer936.github.io/holocubic-web/); no desktop app is required. GitHub Actions compiles the HoloClock Web firmware ahead of time; the browser builds its settings and writes both directly. This is not a WASM compiler. Firmware compilation for the separate experimental ESPHome studio still requires ESPHome.

## HoloClock Web device builder

The device builder installs an experimental replacement application for the original ESP32 HoloClock, not an update to the manufacturer's stock firmware. It replaces the existing application and animation partition. Back up the stock firmware and animations first; restoring them requires compatible stock application and SPIFFS images. It does not change the bootloader, partition table, or NVS. A matching partition table alone does not prove that the hardware is a HoloClock.

Use **Make your clock**: optionally choose a still image, drag the clock, choose 12- or 24-hour time, seconds and AM/PM, and adjust tilt if desired. Confirm the replacement, then choose your device and install; no manual firmware download or other section is required. Changes take effect after installing again. Left/right tilt switches between image-only and image-plus-clock; turn tilt off to keep the clock visible. The preview is approximate. Images are cropped to 240×240; animated images use their first frame. The clock automatically shrinks when needed to fit longer formats. JSON export includes the image and settings but deliberately excludes Wi-Fi credentials. Older exports without the new clock options remain supported. Importing settings does not change the Wi-Fi fields.

The browser sets the clock during installation. Optional Wi-Fi allows the device to sync with public NTP servers; its credentials are sent only over USB and stored **unencrypted on the device**, so do not use this on an untrusted device. Without Wi-Fi, connect the serial console and use **Set HoloClock Web time** after power is removed; `TIME OK` confirms synchronization. The UTC offset is fixed, so adjust it when daylight saving time changes. Tilt and display orientation depend on the hardware and may require adjustment.

## Run locally

Install Node.js 20.19+ or 22.12+, then run:

```sh
npm install
npm run dev
```

Open the displayed localhost URL in a browser with Web Serial on Windows or Linux. Web Serial requires a secure context (HTTPS or localhost), browser permission, and OS permission to access the USB serial device. Linux users may need to join their distribution's serial-port access group and log in again. Close other serial tools before connecting. The optional CH340 filter makes the browser picker shorter; turn it off if your adapter is different. Browsers do not expose operating-system COM or tty names to the page.

## Firmware updates

Select the firmware family and image type that matches your existing installation. HoloClock application images go at `0x10000` (maximum `0x300000` bytes); HoloClock SPIFFS images go at `0x310000` and must be exactly `0xF0000` bytes. AIO application images go at `0x10000` (maximum `0x3D0000` bytes). Application files are checked for an ESP32 image header; SPIFFS file size alone does not establish that its contents are valid. The device's partition table is read and verified before writing, and the selected family must match. **Inspect device layout** performs the read-only check without flashing; it resets the device. Partition layout does not prove which firmware is installed.

Writing erases the sectors occupied by the image. A SPIFFS update replaces all existing animations; disconnecting or flashing incompatible firmware can leave the device unbootable. Back up important data first. These checks cannot establish provenance or compatibility; verify release checksums independently when available.

This is **not** a first-install, firmware-conversion, or recovery flasher: it does not write bootloader, partition table, or boot selector. A device running Fiberpunk or another non-AIO firmware cannot be assumed to have a compatible partition table. The [current upstream partition table](https://github.com/umer936/HoloCubic-AIO-Enhanced/blob/main/AIO_Firmware_PIO/partitions-no-ota.csv) is single-slot; an older [release-binary note](https://github.com/umer936/HoloCubic-AIO-Enhanced/blob/main/dist/README.md) describes a different layout. Use the desktop tool and the instructions for your exact release for first installation and recovery. No release binaries are downloaded automatically.

For example, the upstream v3.5.0 release's checksum-verified `partitions.bin` describes a `0x300000` app slot and SPIFFS at `0x310000`, while that release's firmware source specifies a `0x3D0000` app slot and SPIFFS at `0x3E0000`. Do not use that binary as a matching first-install partition table without resolving the discrepancy.

## Scope and limitations

The animation builder creates a `0xF0000`-byte SPIFFS image locally from MJPEG files or converts one image or browser-supported video into MJPEG frames. Videos are cropped to 240×240 and limited to the first 1–10 seconds; lower frame rate, duration, or quality if the image is too large. Converted JPEG frames must each fit the firmware's 9,999-byte decoder limit. MJPEG contains no timing metadata: the sampling rate controls how many frames are captured, not device playback speed. Animated images use their first frame. HoloClock scans its SPIFFS root for lowercase `.mjpeg` files; filenames must use ASCII letters, numbers, underscores, or hyphens and be at most 29 characters. The image was checked using Arduino's `mkspiffs`, but playback and flashing generated images have not yet been tested on hardware.

## Live display studio (experimental)

The studio exports a separate ESPHome configuration, not a stock HoloClock theme or a ready-to-flash binary. Installing ESPHome replaces the stock firmware and its functionality; the updater above deliberately cannot perform that conversion. Back up anything you want to keep and use the [ESPHome installation process](https://esphome.io/guides/getting_started_hassio/) for a first install, including its complete firmware/partition image. This configuration has not been tested on a physical HoloClock; display orientation, colors, backlight, and hardware behavior may need adjustment.

1. Pick an optional background, check the clock time zone, enable widgets, and drag them or set their coordinates. The preview uses example text; it is not connected to Home Assistant.
2. For every enabled live widget, enter an existing Home Assistant entity ID. Optionally enter an attribute (for example, `message` for a calendar entity). Prayer times, flights, notifications, and appointments must already be provided by your own Home Assistant integrations or sensors; this tool does not fetch or create them. Text is limited to 20 bytes and supported font glyphs, and may be clipped by the display.
3. Download `holoclock.yaml` and, if selected, `background.png` into the same ESPHome configuration directory. Add `wifi_ssid`, `wifi_password`, and a unique `api_encryption_key` to your own `secrets.yaml` locally. The encryption key must be 32 random bytes encoded in base64; you can generate one with `python -c "import secrets,base64; print(base64.b64encode(secrets.token_bytes(32)).decode())"`. The export contains no credentials.
4. Compile and install with ESPHome, then add the device to Home Assistant so it can provide the configured entity states and time. ESPHome downloads the Roboto font during compilation. The configuration is a starting point, not a tested turnkey installation.

The builders work without Web Serial, including in browsers that support the relevant media codecs and canvas features. USB inspection, flashing, and the serial console need Web Serial. Desktop Firefox 151 and newer support it but may require a site-permission add-on; this tool's Firefox flashing flow has not been tested. Chrome and Edge also support Web Serial.

The console uses 115200 baud and remote buttons send the [AIO firmware serial commands](https://github.com/umer936/HoloCubic-AIO-Enhanced/blob/main/AIO_Firmware_PIO/src/HoloCubic_AIO.cpp); stock HoloClock does not implement them. HoloClock firmware may print Wi-Fi credentials to serial, so review logs before sharing. Disconnect the console before flashing. File management and first-time flashing are not implemented. Live integrations require firmware support; an animation image alone cannot provide them.

Run `npm test` for validation tests and `npm run build` for a production bundle. On one ESP32-PICO-D4 HoloClock, the published HoloClock Web firmware and a browser-generated settings image were written and verified using `esptool-js`; the device mounted its settings, detected the MPU6050, and acknowledged clock synchronization. The browser's complete installation flow, physical display appearance, tilt behavior, and stock animation playback still need hardware verification.
