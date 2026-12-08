/*
 * Smart Dual-Bin Trash Level Indicator Using Arduino Nano
 * Dept. of CSE, BMS Institute of Technology & Management (EVS Project)
 *
 * Hardware:
 *   - Arduino Nano (ATmega328P) on Breadboard
 *   - 2x HC-SR04 Ultrasonic Sensors (Bin 1 & Bin 2)
 *   - 2x Red LEDs with 220 Ohm resistors (Full-bin warning)
 *
 * Logic:
 *   - Measures distance (cm) from sensor at bin top to rubbish surface
 *   - Compares each bin's reading with a 10 cm threshold
 *   - Switches ON the Red LED for a bin when distance <= 10 cm
 *   - Prints both distances to Serial Monitor at 9600 baud
 */

// --- Pin Definitions ---
const int BIN1_TRIG_PIN = 2;
const int BIN1_ECHO_PIN = 3;
const int BIN1_RED_LED  = 4;

const int BIN2_TRIG_PIN = 7;
const int BIN2_ECHO_PIN = 8;
const int BIN2_RED_LED  = 9;

// --- Threshold Constant ---
const float THRESHOLD_CM = 10.0; // Red LED turns ON when rubbish is within 10 cm

// Measure distance in centimeters using an HC-SR04 ultrasonic sensor
float readDistanceCm(int trigPin, int echoPin) {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);

  // Send a 10-microsecond HIGH trigger pulse
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  // Measure echo pulse duration in microseconds (timeout 30 ms)
  long duration = pulseIn(echoPin, HIGH, 30000);
  if (duration == 0) {
    return 40.0; // No echo / empty bin fallback
  }

  // Distance = (Time x Speed of Sound 0.034 cm/us) / 2
  float distanceCm = (duration * 0.034f) / 2.0f;
  return distanceCm;
}

void setup() {
  Serial.begin(9600);

  pinMode(BIN1_TRIG_PIN, OUTPUT);
  pinMode(BIN1_ECHO_PIN, INPUT);
  pinMode(BIN1_RED_LED, OUTPUT);

  pinMode(BIN2_TRIG_PIN, OUTPUT);
  pinMode(BIN2_ECHO_PIN, INPUT);
  pinMode(BIN2_RED_LED, OUTPUT);

  digitalWrite(BIN1_RED_LED, LOW);
  digitalWrite(BIN2_RED_LED, LOW);

  Serial.println("Smart Dual-Bin Trash Level Indicator Initialized");
  Serial.println("Threshold: <= 10.0 cm triggers Red LED");
}

void loop() {
  float dist1 = readDistanceCm(BIN1_TRIG_PIN, BIN1_ECHO_PIN);
  float dist2 = readDistanceCm(BIN2_TRIG_PIN, BIN2_ECHO_PIN);

  bool bin1Full = (dist1 <= THRESHOLD_CM);
  bool bin2Full = (dist2 <= THRESHOLD_CM);

  digitalWrite(BIN1_RED_LED, bin1Full ? HIGH : LOW);
  digitalWrite(BIN2_RED_LED, bin2Full ? HIGH : LOW);

  // Print readings to Serial Monitor (9600 baud)
  Serial.print("Bin 1: ");
  Serial.print(dist1, 1);
  Serial.print(" cm [");
  Serial.print(bin1Full ? "FULL - RED LED ON" : "OK");
  Serial.print("]  |  Bin 2: ");
  Serial.print(dist2, 1);
  Serial.print(" cm [");
  Serial.print(bin2Full ? "FULL - RED LED ON" : "OK");
  Serial.println("]");

  delay(500);
}
