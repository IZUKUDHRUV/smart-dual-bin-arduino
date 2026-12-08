/*
 * Smart Dual-Bin Trash Level Indicator Using Arduino
 * --------------------------------------------------
 * Hardware:
 *   - Arduino Uno / Nano
 *   - 2x HC-SR04 Ultrasonic Sensors (Bin 1: Wet/Organic, Bin 2: Dry/Recyclable)
 *   - 16x2 I2C LCD Display (Address 0x27 or 0x3F)
 *   - 6x Status LEDs (Green, Yellow, Red for each bin)
 *   - 1x Active Piezo Buzzer (Full-bin alert)
 *   - 2x Empty/Reset Pushbuttons (optional, with INPUT_PULLUP)
 *
 * Serial Output:
 *   Outputs JSON telemetry at 9600 baud for dashboard / Web Serial integration.
 */

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

// Initialize 16x2 I2C LCD (change 0x27 to 0x3F if needed)
LiquidCrystal_I2C lcd(0x27, 16, 2);

// --- Pin Definitions ---
// Bin 1: Wet / Organic Waste
const int WET_TRIG_PIN   = 2;
const int WET_ECHO_PIN   = 3;
const int WET_LED_GREEN  = 4;
const int WET_LED_YELLOW = 5;
const int WET_LED_RED    = 6;

// Bin 2: Dry / Recyclable Waste
const int DRY_TRIG_PIN   = 7;
const int DRY_ECHO_PIN   = 8;
const int DRY_LED_GREEN  = 9;
const int DRY_LED_YELLOW = 10;
const int DRY_LED_RED    = 11;

// Shared Buzzer Alert
const int BUZZER_PIN     = 12;

// --- Bin Geometry & Threshold Constants ---
const float BIN_HEIGHT_CM      = 40.0; // Total internal depth of bin (empty distance)
const float SENSOR_DEADZONE_CM = 4.0;  // Minimum reliable reading (100% full distance)
const int   WARNING_THRESHOLD  = 60;   // >= 60% triggers Yellow Warning
const int   FULL_THRESHOLD     = 85;   // >= 85% triggers Red Full + Buzzer

const unsigned long SAMPLE_INTERVAL_MS = 500;
unsigned long lastSampleTime = 0;

struct BinReading {
  float distanceCm;
  int fillPercent;
  const char* status;
};

// Measure median-filtered distance in cm from an HC-SR04 sensor
float readUltrasonicCm(int trigPin, int echoPin) {
  float samples[3];
  for (int i = 0; i < 3; i++) {
    digitalWrite(trigPin, LOW);
    delayMicroseconds(2);
    digitalWrite(trigPin, HIGH);
    delayMicroseconds(10);
    digitalWrite(trigPin, LOW);

    long duration = pulseIn(echoPin, HIGH, 30000); // 30ms timeout (~5m max)
    if (duration == 0) {
      samples[i] = BIN_HEIGHT_CM;
    } else {
      samples[i] = (duration * 0.0343f) / 2.0f;
    }
    delay(15);
  }

  // Sort 3 samples and return median to reject spikes
  if (samples[0] > samples[1]) { float t = samples[0]; samples[0] = samples[1]; samples[1] = t; }
  if (samples[1] > samples[2]) { float t = samples[1]; samples[1] = samples[2]; samples[2] = t; }
  if (samples[0] > samples[1]) { float t = samples[0]; samples[0] = samples[1]; samples[1] = t; }

  float clamped = constrain(samples[1], SENSOR_DEADZONE_CM, BIN_HEIGHT_CM);
  return clamped;
}

BinReading evaluateBin(int trigPin, int echoPin, int greenPin, int yellowPin, int redPin) {
  float dist = readUltrasonicCm(trigPin, echoPin);
  float usableRange = BIN_HEIGHT_CM - SENSOR_DEADZONE_CM;
  float filledHeight = BIN_HEIGHT_CM - dist;
  int pct = constrain((int)round((filledHeight / usableRange) * 100.0f), 0, 100);

  digitalWrite(greenPin, LOW);
  digitalWrite(yellowPin, LOW);
  digitalWrite(redPin, LOW);

  const char* status;
  if (pct >= FULL_THRESHOLD) {
    digitalWrite(redPin, HIGH);
    status = "FULL";
  } else if (pct >= WARNING_THRESHOLD) {
    digitalWrite(yellowPin, HIGH);
    status = "WARN";
  } else {
    digitalWrite(greenPin, HIGH);
    status = "OK";
  }

  return { dist, pct, status };
}

void updateLcd(const BinReading& wet, const BinReading& dry) {
  lcd.setCursor(0, 0);
  lcd.print("WET:");
  if (wet.fillPercent < 100) lcd.print(" ");
  if (wet.fillPercent < 10)  lcd.print(" ");
  lcd.print(wet.fillPercent);
  lcd.print("% ");
  lcd.print(wet.status);
  lcd.print("    ");

  lcd.setCursor(0, 1);
  lcd.print("DRY:");
  if (dry.fillPercent < 100) lcd.print(" ");
  if (dry.fillPercent < 10)  lcd.print(" ");
  lcd.print(dry.fillPercent);
  lcd.print("% ");
  lcd.print(dry.status);
  lcd.print("    ");
}

void setup() {
  Serial.begin(9600);

  pinMode(WET_TRIG_PIN, OUTPUT);
  pinMode(WET_ECHO_PIN, INPUT);
  pinMode(WET_LED_GREEN, OUTPUT);
  pinMode(WET_LED_YELLOW, OUTPUT);
  pinMode(WET_LED_RED, OUTPUT);

  pinMode(DRY_TRIG_PIN, OUTPUT);
  pinMode(DRY_ECHO_PIN, INPUT);
  pinMode(DRY_LED_GREEN, OUTPUT);
  pinMode(DRY_LED_YELLOW, OUTPUT);
  pinMode(DRY_LED_RED, OUTPUT);

  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Smart Dual-Bin");
  lcd.setCursor(0, 1);
  lcd.print("Initializing...");
  delay(1200);
  lcd.clear();
}

void loop() {
  unsigned long now = millis();
  if (now - lastSampleTime < SAMPLE_INTERVAL_MS) {
    return;
  }
  lastSampleTime = now;

  BinReading wet = evaluateBin(WET_TRIG_PIN, WET_ECHO_PIN, WET_LED_GREEN, WET_LED_YELLOW, WET_LED_RED);
  BinReading dry = evaluateBin(DRY_TRIG_PIN, DRY_ECHO_PIN, DRY_LED_GREEN, DRY_LED_YELLOW, DRY_LED_RED);

  // Trigger intermittent alert tone if either bin reaches FULL threshold
  if (wet.fillPercent >= FULL_THRESHOLD || dry.fillPercent >= FULL_THRESHOLD) {
    tone(BUZZER_PIN, 2400, 150);
  } else {
    noTone(BUZZER_PIN);
  }

  updateLcd(wet, dry);

  // Emit JSON telemetry line for the Smart Dual-Bin Dashboard
  Serial.print("{\"wet_cm\":");
  Serial.print(wet.distanceCm, 1);
  Serial.print(",\"wet_pct\":");
  Serial.print(wet.fillPercent);
  Serial.print(",\"wet_status\":\"");
  Serial.print(wet.status);
  Serial.print("\",\"dry_cm\":");
  Serial.print(dry.distanceCm, 1);
  Serial.print(",\"dry_pct\":");
  Serial.print(dry.fillPercent);
  Serial.print(",\"dry_status\":\"");
  Serial.print(dry.status);
  Serial.println("\"}");
}
