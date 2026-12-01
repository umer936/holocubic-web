#include <Arduino.h>
#include <Adafruit_ST7789.h>
#include <ArduinoJson.h>
#include <SPIFFS.h>
#include <WiFi.h>
#include <Wire.h>
#include <sys/time.h>

namespace {
constexpr int screenSize = 240;
constexpr int imuAddress = 0x68;
Adafruit_ST7789 display(-1, 2, 4);
GFXcanvas1 clockMask(screenSize, 32);
GFXcanvas1 timerMask(screenSize, 24);
int clockX = 16, clockY = 16, threshold = 4000, utcOffset = 0;
bool clockEnabled = true, tiltEnabled = true, invertTilt = false, use24Hour = true;
bool showSeconds = false, showAmPm = false;
bool tiltImage = false;
bool showClock = true, imuReady = false, redraw = true;
bool redrawText = false;
bool timerEnabled = false;
int timerX = 16, timerY = 80;
time_t timerTarget = 0;
int frameCount = 1, animationFrame = 0;
unsigned long lastFrame = 0;
bool settingsReady = false;
time_t previousTick = -1;
unsigned long lastImuPoll = 0;
String serialLine;

bool writeImu(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(imuAddress);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool readTilt(int16_t &value) {
  Wire.beginTransmission(imuAddress);
  Wire.write(0x3d);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(imuAddress, 2) != 2) return false;
  value = static_cast<int16_t>((Wire.read() << 8) | Wire.read());
  return true;
}

void drawScreen(bool full) {
  if (!clockMask.getBuffer() || !timerMask.getBuffer()) {
    Serial.println("ERROR display buffer allocation failed");
    redraw = redrawText = false;
    return;
  }
  clockMask.fillScreen(0);
  timerMask.fillScreen(0);
  int firstRow = screenSize, lastRow = 0;
  if (clockEnabled && showClock) {
    const time_t local = time(nullptr) + utcOffset * 60;
    char text[16];
    const bool amPm = !use24Hour && showAmPm;
    const char *format = use24Hour
      ? (showSeconds ? "%H:%M:%S" : "%H:%M")
      : (showSeconds ? (amPm ? "%I:%M:%S %p" : "%I:%M:%S") : (amPm ? "%I:%M %p" : "%I:%M"));
    snprintf(text, sizeof(text), "%s%s%s", "--:--", showSeconds ? ":--" : "", amPm ? " --" : "");
    if (time(nullptr) >= 1609459200) {
      struct tm clockTime;
      gmtime_r(&local, &clockTime);
      strftime(text, sizeof(text), format, &clockTime);
    }
    const int length = 5 + (showSeconds ? 3 : 0) + (amPm ? 3 : 0);
    const int size = length * 24 <= screenSize ? 4 : 3;
    clockMask.setTextSize(size);
    clockMask.setTextColor(1);
    clockMask.setCursor(clockX, 0);
    clockMask.print(text);
    firstRow = min(firstRow, clockY);
    lastRow = max(lastRow, min(screenSize, clockY + size * 8));
  }
  if (timerEnabled && showClock) {
    char text[20] = "--:--:--";
    const time_t now = time(nullptr);
    if (now >= 1609459200) {
      const long remaining = timerTarget > now ? timerTarget - now : 0;
      if (remaining >= 100L * 3600) {
        const long days = remaining / 86400;
        if (days > 999) snprintf(text, sizeof(text), "999d+");
        else snprintf(text, sizeof(text), "%ldd %02ld:%02ld", days, remaining / 3600 % 24, remaining / 60 % 60);
      } else {
        snprintf(text, sizeof(text), "%02ld:%02ld:%02ld", remaining / 3600, remaining / 60 % 60, remaining % 60);
      }
    }
    timerMask.setTextSize(3);
    timerMask.setTextColor(1);
    timerMask.setCursor(timerX, 0);
    timerMask.print(text);
    firstRow = min(firstRow, timerY);
    lastRow = max(lastRow, min(screenSize, timerY + 24));
    static bool timerReported = false;
    if (!timerReported) { Serial.println("COUNTDOWN DRAWN"); timerReported = true; }
  }
  static int lastDrawMode = -1;
  const int drawMode = clockEnabled && showClock;
  if (drawMode != lastDrawMode) { Serial.println(drawMode ? "DRAW clock" : "DRAW image"); lastDrawMode = drawMode; }
  if (full) { firstRow = 0; lastRow = screenSize; }
  if (firstRow < lastRow) {
    char path[24] = "/background.rgb";
    const bool alternate = !showClock && tiltImage;
    if (alternate) snprintf(path, sizeof(path), "/tilt.rgb");
    else if (animationFrame > 0) snprintf(path, sizeof(path), "/frame%d.rgb", animationFrame);
    File image = SPIFFS.open(path, "r");
    if (!image && (alternate || animationFrame > 0)) Serial.println("ERROR scene image unavailable");
    if (image && image.size() != screenSize * screenSize * 2) {
      Serial.println("ERROR invalid background size");
      image.close();
    }
    if (image && !image.seek(firstRow * screenSize * 2)) {
      Serial.println("ERROR background seek failed");
      image.close();
    }
    uint8_t bytes[screenSize * 2];
    uint16_t pixels[screenSize];
    for (int y = firstRow; y < lastRow; ++y) {
      if (image && image.read(bytes, sizeof(bytes)) != sizeof(bytes)) {
        Serial.println("ERROR background read failed");
        image.close();
      }
      for (int x = 0; x < screenSize; ++x) {
        pixels[x] = image ? (bytes[x * 2] << 8) | bytes[x * 2 + 1] : ST77XX_BLACK;
        if ((clockEnabled && showClock && y >= clockY && y < clockY + 32 && clockMask.getPixel(x, y - clockY)) ||
            (timerEnabled && showClock && y >= timerY && y < timerY + 24 && timerMask.getPixel(x, y - timerY))) {
          pixels[x] = ST77XX_WHITE;
        }
      }
      display.drawRGBBitmap(0, y, pixels, screenSize, 1);
    }
    static bool reported = false;
    if (image && !reported) { Serial.println("BACKGROUND OK"); reported = true; }
    static bool animationReported = false;
    if (image && !alternate && animationFrame > 0 && !animationReported) {
      Serial.println("ANIMATION OK");
      animationReported = true;
    }
    static bool tiltReported = false;
    if (image && alternate && !tiltReported) {
      Serial.println("TILT IMAGE OK");
      tiltReported = true;
    }
  }
  redraw = redrawText = false;
}

void readSerial() {
  while (Serial.available()) {
    const char c = Serial.read();
    if (c == '\n') {
      if (serialLine.startsWith("TIME ")) {
        char *end = nullptr;
        const long seconds = strtol(serialLine.c_str() + 5, &end, 10);
        if (!settingsReady) {
          Serial.println("ERROR settings unavailable");
        } else if (end && *end == '\0' && seconds >= 1609459200L) {
          timeval now = { seconds, 0 };
          settimeofday(&now, nullptr);
          Serial.println("TIME OK");
          redraw = true;
        } else Serial.println("ERROR invalid time");
      }
      serialLine = "";
    } else if (c != '\r') {
      if (serialLine.length() < 80) serialLine += c;
      else serialLine = "";
    }
  }
}
}

void setup() {
  Serial.begin(115200);
  pinMode(5, OUTPUT);
  digitalWrite(5, HIGH);
  SPI.begin(18, -1, 23, -1);
  display.init(screenSize, screenSize, SPI_MODE3);
  display.setRotation(2);
  const uint8_t mirror = 0x40;
  display.sendCommand(ST77XX_MADCTL, &mirror, 1);
  display.fillScreen(ST77XX_BLACK);
  digitalWrite(5, LOW);
  if (!SPIFFS.begin(false)) {
    Serial.println("ERROR could not mount settings partition");
    display.setCursor(5, 5);
    display.setTextColor(ST77XX_WHITE);
    display.println("Settings unavailable");
    return;
  }
  File file = SPIFFS.open("/settings.json", "r");
  DynamicJsonDocument settings(2048);
  if (!file || deserializeJson(settings, file)) {
    Serial.println("ERROR could not read settings");
    display.setCursor(5, 5);
    display.setTextColor(ST77XX_WHITE);
    display.println("Settings unavailable");
    return;
  }
  clockX = constrain(settings["clock"]["x"] | 16, 0, 239);
  clockY = constrain(settings["clock"]["y"] | 16, 0, 239);
  clockEnabled = settings["clock"]["enabled"] | true;
  use24Hour = settings["clock"]["format24"] | true;
  showSeconds = settings["clock"]["showSeconds"] | false;
  showAmPm = settings["clock"]["showAmPm"] | false;
  timerEnabled = settings["timer"]["enabled"] | false;
  timerTarget = settings["timer"]["target"] | 0L;
  timerX = constrain(settings["timer"]["x"] | 16, 0, 42);
  timerY = constrain(settings["timer"]["y"] | 80, 0, 216);
  frameCount = constrain(settings["frameCount"] | 1, 1, 4);
  tiltImage = settings["tiltImage"] | false;
  tiltEnabled = settings["tilt"]["enabled"] | true;
  invertTilt = settings["tilt"]["invert"] | false;
  threshold = constrain(settings["tilt"]["threshold"] | 4000, 2000, 12000);
  utcOffset = constrain(settings["utcOffsetMinutes"] | 0, -720, 840);
  showClock = true;
  Wire.begin(32, 33);
  Wire.setClock(400000);
  imuReady = writeImu(0x6b, 0) && writeImu(0x1c, 0);
  Serial.println(imuReady ? "IMU OK" : "ERROR MPU6050 unavailable");
  const char *ssid = settings["wifi"]["ssid"] | "";
  const char *password = settings["wifi"]["password"] | "";
  if (ssid[0]) {
    WiFi.mode(WIFI_STA);
    WiFi.begin(ssid, password);
    configTime(0, 0, "pool.ntp.org", "time.google.com");
  }
  settingsReady = true;
  Serial.println("HOLOCLOCK WEB READY");
}

void loop() {
  readSerial();
  if (!settingsReady) { delay(100); return; }
  if (tiltEnabled && imuReady && millis() - lastImuPoll >= 120) {
    lastImuPoll = millis();
    int16_t reading;
    if (readTilt(reading)) {
      int value = reading;
      if (invertTilt) value = -value;
      if (value > threshold && showClock) { showClock = false; redraw = true; }
      if (value < -threshold && !showClock) { showClock = true; redraw = true; }
    } else {
      Serial.println("ERROR MPU6050 read failed");
      imuReady = false;
    }
  }
  if (frameCount > 1 && millis() - lastFrame >= 500) {
    lastFrame = millis();
    animationFrame = (animationFrame + 1) % frameCount;
    if (showClock || !tiltImage) redraw = true;
  }
  const time_t now = time(nullptr);
  const time_t tick = now >= 1609459200 ? ((showSeconds || timerEnabled) ? now : now / 60) : -1;
  if (tick != previousTick) {
    previousTick = tick;
    if ((clockEnabled || timerEnabled) && showClock) redrawText = true;
  }
  if (redraw || redrawText) drawScreen(redraw);
  delay(10);
}
