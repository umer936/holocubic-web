export const WIDGETS = [
  { key: "clock", label: "Clock", sample: "12:34", x: 16, y: 14, enabled: true },
  { key: "calendar", label: "Calendar", sample: "Calendar: Appointment", x: 16, y: 72 },
  { key: "prayer", label: "Prayer", sample: "Prayer: 5:30 PM", x: 16, y: 103 },
  { key: "flight", label: "Flight", sample: "Flight: On time", x: 16, y: 134 },
  { key: "notification", label: "Notification", sample: "Notice: Hello!", x: 16, y: 165 }
];

export function makeEsphomeConfig(widgets, hasBackground, timezone = "UTC") {
  const active = widgets.filter((widget) => widget.enabled);
  for (const widget of active) {
    if (!WIDGETS.some((item) => item.key === widget.key) ||
        !Number.isInteger(widget.x) || widget.x < 0 || widget.x > 239 ||
        !Number.isInteger(widget.y) || widget.y < 0 || widget.y > 239) {
      throw new Error("Widget coordinates must be whole numbers from 0 to 239.");
    }
    if (widget.key !== "clock" && !/^[a-z0-9_]+\.[a-z0-9_]+$/.test(widget.entity || "")) {
      throw new Error(`${widget.label}: enter a Home Assistant entity ID, such as sensor.example.`);
    }
    if (widget.attribute && !/^[a-zA-Z0-9_]+$/.test(widget.attribute)) {
      throw new Error(`${widget.label}: attribute names may contain only letters, numbers, and underscores.`);
    }
  }
  const sensors = active.filter((widget) => widget.key !== "clock");
  const clock = active.find((widget) => widget.key === "clock");
  if (clock && !/^[a-zA-Z0-9_+-]+(?:\/[a-zA-Z0-9_+-]+)*$/.test(timezone)) {
    throw new Error("Enter a valid time zone, such as America/Chicago.");
  }
  let yaml = `# Experimental ESPHome configuration for a HoloClock device. See the project README.
esphome:
  name: holoclock
esp32:
  variant: ESP32
  flash_size: 4MB
logger:
api:
  encryption:
    key: !secret api_encryption_key
wifi:
  ssid: !secret wifi_ssid
  password: !secret wifi_password
spi:
  clk_pin: GPIO18
  mosi_pin: GPIO23
output:
  - platform: gpio
    id: screen_backlight
    pin:
      number: GPIO5
      inverted: true
switch:
  - platform: output
    name: Display backlight
    output: screen_backlight
    restore_mode: ALWAYS_ON
`;
  if (clock) yaml += `time:
  - platform: homeassistant
    id: home_time
    timezone: ${timezone}
`;
  if (sensors.length) {
    yaml += "text_sensor:\n";
    for (const widget of sensors) {
      yaml += `  - platform: homeassistant
    id: value_${widget.key}
    entity_id: ${widget.entity}
`;
      if (widget.attribute) yaml += `    attribute: ${widget.attribute}\n`;
    }
  }
  if (clock || sensors.length) {
    yaml += "font:\n";
    if (clock) yaml += `  - file: gfonts://Roboto
    id: clock_font
    size: 30
`;
    if (sensors.length) yaml += `  - file: gfonts://Roboto
    id: widget_font
    size: 14
`;
  }
  if (hasBackground) yaml += `image:
  - platform: file
    file: background.png
    id: background_image
    type: RGB565
`;
  yaml += `display:
  - platform: mipi_spi
    model: ST7789V
    dimensions:
      width: 240
      height: 240
    dc_pin: GPIO2
    reset_pin: GPIO4
    update_interval: 1s
    lambda: |-
      it.fill(Color::BLACK);
`;
  if (hasBackground) yaml += "      it.image(0, 0, id(background_image));\n";
  if (clock) yaml += `      if (id(home_time).now().is_valid())
        it.strftime(${clock.x}, ${clock.y}, id(clock_font), "%H:%M", id(home_time).now());
      else
        it.print(${clock.x}, ${clock.y}, id(clock_font), "--:--");
`;
  for (const widget of sensors) {
    const label = { calendar: "Calendar", prayer: "Prayer", flight: "Flight", notification: "Notice" }[widget.key];
    yaml += `      it.printf(${widget.x}, ${widget.y}, id(widget_font), "${label}: %.20s", id(value_${widget.key}).state.c_str());
`;
  }
  return yaml;
}
