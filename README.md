# HoloCubic Web

A browser-first companion for the [Fiberpunk HoloClock](https://github.com/fiberpunk1/HoloClock) device. It can install the project's own firmware, inspect a compatible device, and offers separate tools for stock HoloClock firmware and [HoloCubic AIO Enhanced](https://github.com/umer936/HoloCubic-AIO-Enhanced).

**Names:** HoloClock refers to the device or its original Fiberpunk firmware. HoloCubic Web refers to this website and its experimental firmware. HoloCubic AIO is a separate firmware project. ESPHome is a separate firmware platform for connecting devices to Home Assistant.

Use the [hosted site](https://umer936.github.io/holocubic-web/); no desktop app is required for the main builder. GitHub Actions compiles HoloCubic Web firmware ahead of time; the browser builds its settings and writes both directly. This is not a WASM compiler. The separate experimental ESPHome configuration requires ESPHome to build and install.

## HoloCubic Web device builder

The device builder installs an experimental replacement application for the original ESP32 HoloClock, not an update to the manufacturer's stock firmware. It replaces the existing application and animation partition. Back up the stock firmware and animations first; restoring them requires compatible stock application and SPIFFS images. It does not change the bootloader, partition table, or NVS. A matching partition table alone does not prove that the hardware is a HoloClock.

Use **Make your clock**: optionally choose a background image or video, drag the clock, choose 12- or 24-hour time, seconds and AM/PM, and adjust tilt if desired. Open the large editor to choose a background or built-in animation, add and reposition up to four image, text, or shape layers, and add a countdown. Select a layer and drag its corner on the preview to resize it, or use the dimension fields. Text and shapes become still-image layers and cannot be edited as text or shapes later. The optional **Space & focus starter** combines floating stars with a countdown set for 25 minutes from the time you click it. A built-in animation replaces the background but keeps the other items. Confirm the replacement, then choose your device and install; no manual firmware download or other section is required. Changes take effect after installing again.

The preview is approximate. Backgrounds are cropped to 240×240; videos are sampled at the chosen 1–3 frames per second, with at most six frames from the beginning. Built-in effects can also play at the chosen speed. Changing speed after importing a video changes playback, not which frames were captured. Animated image files use their first frame. Image layers are flattened into each background frame. The clock automatically shrinks to fit longer formats. The countdown needs a synchronized clock: it shows hours/minutes/seconds below 100 hours and days/hours/minutes for longer intervals (over 999 days shows `999d+`). Left/right tilt switches between image-only and image with clock/countdown; turn tilt off to keep them visible. The editor can optionally set and preview a different still image for the tilt view; it replaces the entire clock view, including its image layers. If no tilt image is selected, the image-only view uses the main background and image layers as before. JSON export includes media, positions, and settings but deliberately excludes Wi-Fi and Home Assistant credentials. Older exports remain supported. Importing settings does not change credential fields.

The optional AI layout workflow can send your description and a generic prompt directly to OpenAI using your own API key only after you check consent and select **Generate suggestion**. It does not send images, Wi-Fi credentials, Home Assistant data, or the current layout; do not put private information in your description. OpenAI may charge for use and retain requests; browser extensions may access page data, so use a restricted key in a trusted browser. The key is cleared after the request and is not saved. Alternatively, copy the generic prompt to another AI tool and paste its JSON response. Apply the suggestion to preview clock/countdown positions, clock format, and an optional built-in effect before installing; an effect replaces the background.

The browser sets the clock during installation. Optional Wi-Fi allows the device to sync with public NTP servers; its credentials are sent only over USB and stored **unencrypted on the device**, so do not use this on an untrusted device. Without Wi-Fi, use **Set time only** after power is removed; this does not reinstall the firmware. The UTC offset is fixed, so adjust it when daylight saving time changes. Tilt and display orientation depend on the hardware and may require adjustment.

### Home Assistant in HoloCubic Web firmware (experimental)

The optional **Live Home Assistant state** section displays one entity's state, or an optional attribute such as a calendar's `message`, refreshed approximately once per minute over HTTPS. Drag its sample on the preview to position it. The device shows up to 14 ASCII characters; other characters become `?`. It does not subscribe to events, report device data, or create entities. An event or notification must first be exposed through an entity in Home Assistant.

Enter Wi-Fi credentials, the HTTPS origin matching your Home Assistant certificate, a long-lived access token, and the certificate authority's PEM certificate. The device verifies HTTPS using that CA and requires a synchronized clock. The token is stored **unencrypted on the device** and is excluded from settings exports; use a dedicated account with the least access possible and a trusted device and network. HTTP, unverified TLS, CA bundles containing multiple certificates, redirects, and responses without a known content length are not supported. The Home Assistant connection has not yet been verified against a real Home Assistant server.

The upstream HoloClock hardware definitions do not identify a speaker, buzzer, or vibration motor. Sound or vibration cannot be assumed on this device without confirming the hardware; external hardware may be needed.

## Run locally

Install Node.js 20.19+ or 22.12+, then run:

```sh
npm install
npm run dev
```

Open the displayed localhost URL in a browser with Web Serial on Windows or Linux. Web Serial requires a secure context (HTTPS or localhost), browser permission, and OS permission to access the USB serial device. Linux users may need to join their distribution's serial-port access group and log in again. Close other serial tools before connecting. The optional CH340 filter makes the browser picker shorter; turn it off if your adapter is different. Browsers do not expose operating-system COM or tty names to the page.

The local Vite development server uses firmware from the published site when no local prebuilt firmware is available. Local changes to firmware or settings may not be supported by that published build; use a matching local firmware build or the published site for installation.

## Firmware updates

Select the firmware family and image type that matches your existing installation. HoloClock application images go at `0x10000` (maximum `0x300000` bytes); HoloClock SPIFFS images go at `0x310000` and must be exactly `0xF0000` bytes. HoloCubic AIO application images go at `0x10000` (maximum `0x3D0000` bytes). Application files are checked for an ESP32 image header; SPIFFS file size alone does not establish that its contents are valid. The device's partition table is read and verified before writing, and the selected family must match. **Inspect device layout** performs the read-only check without flashing; it resets the device. Partition layout does not prove which firmware is installed.

Writing erases the sectors occupied by the image. A SPIFFS update replaces all existing animations; disconnecting or flashing incompatible firmware can leave the device unbootable. Back up important data first. These checks cannot establish provenance or compatibility; verify release checksums independently when available.

The manual updater is **not** a first-install, firmware-conversion, or recovery flasher: it does not write bootloader, partition table, or boot selector. A device running Fiberpunk or another non-AIO firmware cannot be assumed to have a compatible partition table. The [current upstream partition table](https://github.com/umer936/HoloCubic-AIO-Enhanced/blob/main/AIO_Firmware_PIO/partitions-no-ota.csv) is single-slot; an older [release-binary note](https://github.com/umer936/HoloCubic-AIO-Enhanced/blob/main/dist/README.md) describes a different layout. Use the desktop tool and the instructions for your exact release for first installation and recovery. The manual updater does not download third-party firmware binaries automatically.

For example, the upstream v3.5.0 release's checksum-verified `partitions.bin` describes a `0x300000` app slot and SPIFFS at `0x310000`, while that release's firmware source specifies a `0x3D0000` app slot and SPIFFS at `0x3E0000`. Do not use that binary as a matching first-install partition table without resolving the discrepancy.

## Scope and limitations

The animation builder creates a `0xF0000`-byte SPIFFS image locally from MJPEG files or converts one image or browser-supported video into MJPEG frames. Videos are cropped to 240×240 and limited to the first 1–10 seconds; lower frame rate, duration, or quality if the image is too large. Converted JPEG frames must each fit the firmware's 9,999-byte decoder limit. MJPEG contains no timing metadata: the sampling rate controls how many frames are captured, not device playback speed. Animated images use their first frame. HoloClock scans its SPIFFS root for lowercase `.mjpeg` files; filenames must use ASCII letters, numbers, underscores, or hyphens and be at most 29 characters. The image was checked using Arduino's `mkspiffs`, but playback and flashing generated images have not yet been tested on hardware.

## Home Assistant connection (experimental ESPHome configuration)

The experimental editor exports firmware configuration for the device, not a Home Assistant dashboard card. Once the separate ESPHome firmware is built, installed, and paired, it can read selected Home Assistant entity states or attributes for the display and expose a backlight switch to Home Assistant. It does not subscribe to arbitrary Home Assistant events or report tilt data.

HoloCubic Web firmware's separate experimental connection can display one entity state or attribute, but does not report device data or subscribe to Home Assistant events. The ESPHome configuration is separate, not a ready-to-flash binary; installing it replaces the existing firmware and functionality, and this site's one-click installer cannot install it. Back up anything you want to keep and use the [ESPHome installation process](https://esphome.io/guides/getting_started_hassio/) for a first install, including its complete firmware/partition image. This configuration has not been tested on a physical HoloClock; display orientation, colors, backlight, and hardware behavior may need adjustment.

1. Pick an optional background, check the clock time zone, enable widgets, and drag them or set their coordinates. The preview uses example text; it is not connected to Home Assistant.
2. For every enabled live widget, enter an existing Home Assistant entity ID. Optionally enter an attribute (for example, `message` for a calendar entity). Prayer times, flights, notifications, and appointments must already be provided by your own Home Assistant integrations or sensors; this tool does not fetch or create them. Text is limited to 20 bytes and supported font glyphs, and may be clipped by the display.
3. Download `holoclock.yaml` and, if selected, `background.png` into the same ESPHome configuration directory. Add `wifi_ssid`, `wifi_password`, and a unique `api_encryption_key` to your own `secrets.yaml` locally. The encryption key must be 32 random bytes encoded in base64; you can generate one with `python -c "import secrets,base64; print(base64.b64encode(secrets.token_bytes(32)).decode())"`. The export contains no credentials.
4. Compile and install with ESPHome, then add the device to Home Assistant so it can provide the configured entity states and time. ESPHome downloads the Roboto font during compilation. The configuration is a starting point, not a tested turnkey installation.

The builders work without Web Serial, including in browsers that support the relevant media codecs and canvas features. USB inspection, flashing, and the serial console need Web Serial. Desktop Firefox 151 and newer support it but may require a site-permission add-on; this tool's Firefox flashing flow has not been tested. Chrome and Edge also support Web Serial.

The console uses 115200 baud and remote buttons send the [HoloCubic AIO firmware serial commands](https://github.com/umer936/HoloCubic-AIO-Enhanced/blob/main/AIO_Firmware_PIO/src/HoloCubic_AIO.cpp); stock HoloClock and HoloCubic Web firmware do not implement them. Firmware may print Wi-Fi credentials to serial, so review logs before sharing. Disconnect the console before flashing. File management and first-time flashing are not implemented. Live integrations require firmware support; an animation image alone cannot provide them.

Run `npm test` for validation tests and `npm run build` for a production bundle. On one ESP32-PICO-D4 HoloClock, the published HoloCubic Web firmware and a browser-generated settings image were written and verified using `esptool-js`; the device mounted its settings, detected the MPU6050, and acknowledged clock synchronization. The browser's complete installation flow, physical display appearance, tilt behavior, and stock animation playback still need hardware verification.
