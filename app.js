(() => {
  "use strict";

  // --- Hardware Constants (matching arduino/smart_dual_bin.ino) ---
  const BIN_HEIGHT_CM = 40.0;
  const SENSOR_DEADZONE_CM = 4.0;
  const WARNING_THRESHOLD = 60;
  const FULL_THRESHOLD = 85;
  const BASE_SAMPLE_MS = 500;

  // Embedded copy of smart_dual_bin.ino for Code Viewer & Download
  const ARDUINO_SKETCH = `/*
 * Smart Dual-Bin Trash Level Indicator Using Arduino
 * Hardware: Arduino Uno, 2x HC-SR04, 16x2 I2C LCD (0x27), 6x LEDs, Buzzer
 */

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

const int WET_TRIG_PIN   = 2;
const int WET_ECHO_PIN   = 3;
const int WET_LED_GREEN  = 4;
const int WET_LED_YELLOW = 5;
const int WET_LED_RED    = 6;

const int DRY_TRIG_PIN   = 7;
const int DRY_ECHO_PIN   = 8;
const int DRY_LED_GREEN  = 9;
const int DRY_LED_YELLOW = 10;
const int DRY_LED_RED    = 11;

const int BUZZER_PIN     = 12;

const float BIN_HEIGHT_CM      = 40.0;
const float SENSOR_DEADZONE_CM = 4.0;
const int   WARNING_THRESHOLD  = 60;
const int   FULL_THRESHOLD     = 85;

const unsigned long SAMPLE_INTERVAL_MS = 500;
unsigned long lastSampleTime = 0;

struct BinReading {
  float distanceCm;
  int fillPercent;
  const char* status;
};

float readUltrasonicCm(int trigPin, int echoPin) {
  float samples[3];
  for (int i = 0; i < 3; i++) {
    digitalWrite(trigPin, LOW);
    delayMicroseconds(2);
    digitalWrite(trigPin, HIGH);
    delayMicroseconds(10);
    digitalWrite(trigPin, LOW);

    long duration = pulseIn(echoPin, HIGH, 30000);
    samples[i] = (duration == 0) ? BIN_HEIGHT_CM : (duration * 0.0343f) / 2.0f;
    delay(15);
  }
  if (samples[0] > samples[1]) { float t = samples[0]; samples[0] = samples[1]; samples[1] = t; }
  if (samples[1] > samples[2]) { float t = samples[1]; samples[1] = samples[2]; samples[2] = t; }
  if (samples[0] > samples[1]) { float t = samples[0]; samples[0] = samples[1]; samples[1] = t; }
  return constrain(samples[1], SENSOR_DEADZONE_CM, BIN_HEIGHT_CM);
}

BinReading evaluateBin(int trigPin, int echoPin, int greenPin, int yellowPin, int redPin) {
  float dist = readUltrasonicCm(trigPin, echoPin);
  float usableRange = BIN_HEIGHT_CM - SENSOR_DEADZONE_CM;
  int pct = constrain((int)round(((BIN_HEIGHT_CM - dist) / usableRange) * 100.0f), 0, 100);

  digitalWrite(greenPin, LOW);
  digitalWrite(yellowPin, LOW);
  digitalWrite(redPin, LOW);

  const char* status = "OK";
  if (pct >= FULL_THRESHOLD) {
    digitalWrite(redPin, HIGH);
    status = "FULL";
  } else if (pct >= WARNING_THRESHOLD) {
    digitalWrite(yellowPin, HIGH);
    status = "WARN";
  } else {
    digitalWrite(greenPin, HIGH);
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
  pinMode(WET_TRIG_PIN, OUTPUT);   pinMode(WET_ECHO_PIN, INPUT);
  pinMode(WET_LED_GREEN, OUTPUT);  pinMode(WET_LED_YELLOW, OUTPUT); pinMode(WET_LED_RED, OUTPUT);
  pinMode(DRY_TRIG_PIN, OUTPUT);   pinMode(DRY_ECHO_PIN, INPUT);
  pinMode(DRY_LED_GREEN, OUTPUT);  pinMode(DRY_LED_YELLOW, OUTPUT); pinMode(DRY_LED_RED, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  lcd.init();
  lcd.backlight();
}

void loop() {
  unsigned long now = millis();
  if (now - lastSampleTime < SAMPLE_INTERVAL_MS) return;
  lastSampleTime = now;

  BinReading wet = evaluateBin(WET_TRIG_PIN, WET_ECHO_PIN, WET_LED_GREEN, WET_LED_YELLOW, WET_LED_RED);
  BinReading dry = evaluateBin(DRY_TRIG_PIN, DRY_ECHO_PIN, DRY_LED_GREEN, DRY_LED_YELLOW, DRY_LED_RED);

  if (wet.fillPercent >= FULL_THRESHOLD || dry.fillPercent >= FULL_THRESHOLD) {
    tone(BUZZER_PIN, 2400, 150);
  } else {
    noTone(BUZZER_PIN);
  }
  updateLcd(wet, dry);

  Serial.print("{\\"wet_cm\\":");     Serial.print(wet.distanceCm, 1);
  Serial.print(",\\"wet_pct\\":");    Serial.print(wet.fillPercent);
  Serial.print(",\\"wet_status\\":\\""); Serial.print(wet.status);
  Serial.print("\\",\\"dry_cm\\":");   Serial.print(dry.distanceCm, 1);
  Serial.print(",\\"dry_pct\\":");    Serial.print(dry.fillPercent);
  Serial.print(",\\"dry_status\\":\\""); Serial.print(dry.status);
  Serial.println("\\"}");
}`;

  // --- Application State ---
  const state = {
    wet: {
      level: 28,
      targetLevel: 28,
      status: "OK",
      lidAngle: 0,
      lidTimer: 0,
      waves: [],
      particles: [],
      settledItems: generateSettledItems("wet", 10)
    },
    dry: {
      level: 42,
      targetLevel: 42,
      status: "OK",
      lidAngle: 0,
      lidTimer: 0,
      waves: [],
      particles: [],
      settledItems: generateSettledItems("dry", 14)
    },
    autoFill: true,
    paused: false,
    speed: 1.0,
    audioEnabled: false,
    webSerialConnected: false,
    cycleCount: 0,
    itemsDisposed: 0,
    collectionsTriggered: 0,
    history: [], // { wet, dry }
    lastFrameTime: performance.now(),
    sampleAccumulator: 0,
    autoDropAccumulator: 0,
    pulsePhase: 0
  };

  // --- DOM Elements ---
  const el = {
    simCanvas: document.getElementById("simCanvas"),
    trendCanvas: document.getElementById("trendCanvas"),
    wetPctValue: document.getElementById("wetPctValue"),
    wetDistValue: document.getElementById("wetDistValue"),
    wetFreeValue: document.getElementById("wetFreeValue"),
    wetBadge: document.getElementById("wetBadge"),
    wetProgressBar: document.getElementById("wetProgressBar"),
    dryPctValue: document.getElementById("dryPctValue"),
    dryDistValue: document.getElementById("dryDistValue"),
    dryFreeValue: document.getElementById("dryFreeValue"),
    dryBadge: document.getElementById("dryBadge"),
    dryProgressBar: document.getElementById("dryProgressBar"),
    lcdLine1: document.getElementById("lcdLine1"),
    lcdLine2: document.getElementById("lcdLine2"),
    buzzerBadge: document.getElementById("buzzerBadge"),
    sampleRateText: document.getElementById("sampleRateText"),
    cycleCountText: document.getElementById("cycleCountText"),
    priorityChip: document.getElementById("priorityChip"),
    itemsDisposedText: document.getElementById("itemsDisposedText"),
    collectionsCountText: document.getElementById("collectionsCountText"),
    wetSlider: document.getElementById("wetSlider"),
    wetSliderLabel: document.getElementById("wetSliderLabel"),
    drySlider: document.getElementById("drySlider"),
    drySliderLabel: document.getElementById("drySliderLabel"),
    speedSlider: document.getElementById("speedSlider"),
    speedLabel: document.getElementById("speedLabel"),
    btnThrowWet: document.getElementById("btnThrowWet"),
    btnThrowDry: document.getElementById("btnThrowDry"),
    btnAutoFill: document.getElementById("btnAutoFill"),
    btnPauseSim: document.getElementById("btnPauseSim"),
    btnEmptyWet: document.getElementById("btnEmptyWet"),
    btnEmptyDry: document.getElementById("btnEmptyDry"),
    btnFillWetFull: document.getElementById("btnFillWetFull"),
    btnFillDryFull: document.getElementById("btnFillDryFull"),
    btnEmptyAll: document.getElementById("btnEmptyAll"),
    btnAudioToggle: document.getElementById("btnAudioToggle"),
    audioIcon: document.getElementById("audioIcon"),
    audioLabel: document.getElementById("audioLabel"),
    btnWebSerial: document.getElementById("btnWebSerial"),
    connectionLabel: document.getElementById("connectionLabel"),
    ledWetG: document.getElementById("ledWetG"),
    ledWetY: document.getElementById("ledWetY"),
    ledWetR: document.getElementById("ledWetR"),
    ledDryG: document.getElementById("ledDryG"),
    ledDryY: document.getElementById("ledDryY"),
    ledDryR: document.getElementById("ledDryR"),
    buzzerStrip: document.getElementById("buzzerStrip"),
    buzzerSub: document.getElementById("buzzerSub"),
    pinD2: document.getElementById("pinD2"),
    pinD3: document.getElementById("pinD3"),
    pinD7: document.getElementById("pinD7"),
    pinD8: document.getElementById("pinD8"),
    eventList: document.getElementById("eventList"),
    serialConsole: document.getElementById("serialConsole"),
    btnClearSerial: document.getElementById("btnClearSerial"),
    arduinoCodeBlock: document.getElementById("arduinoCodeBlock"),
    btnCopyCode: document.getElementById("btnCopyCode"),
    btnDownloadCode: document.getElementById("btnDownloadCode")
  };

  const simCtx = el.simCanvas.getContext("2d");
  const trendCtx = el.trendCanvas.getContext("2d");

  // --- Audio (Web Audio API piezo beep) ---
  let audioCtx = null;
  function playBuzzerBeep() {
    if (!state.audioEnabled) return;
    try {
      if (!audioCtx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        audioCtx = new AudioContext();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume();
      }
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "square";
      osc.frequency.value = 2400;
      gain.gain.setValueAtTime(0.035, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.13);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.14);
    } catch (_) {
      // Ignore audio autoplay blocks gracefully
    }
  }

  // --- Helpers ---
  function generateSettledItems(type, count) {
    const items = [];
    for (let i = 0; i < count; i++) {
      items.push({
        rx: 0.12 + Math.random() * 0.76,
        ry: 0.15 + Math.random() * 0.75,
        rot: Math.random() * Math.PI * 2,
        kind: type === "wet" ? (i % 3) : (i % 3)
      });
    }
    return items;
  }

  function pctToDistanceCm(pct) {
    const usable = BIN_HEIGHT_CM - SENSOR_DEADZONE_CM;
    const clamped = Math.max(0, Math.min(100, pct));
    return Number((BIN_HEIGHT_CM - (clamped / 100) * usable).toFixed(1));
  }

  function distanceToEchoUs(cm) {
    return Math.round((cm * 2) / 0.0343);
  }

  function getStatusFromPct(pct) {
    if (pct >= FULL_THRESHOLD) return "FULL";
    if (pct >= WARNING_THRESHOLD) return "WARN";
    return "OK";
  }

  function formatLcdRow(label, pct, status) {
    const pStr = String(pct).padStart(3, " ");
    return `${label}:${pStr}% ${status}`.padEnd(16, " ");
  }

  function nowTimeStr() {
    const d = new Date();
    return d.toTimeString().slice(0, 8);
  }

  function logEvent(message, severity = "info") {
    const li = document.createElement("li");
    if (severity === "FULL") li.className = "evt-full";
    else if (severity === "WARN") li.className = "evt-warn";

    const msgSpan = document.createElement("span");
    msgSpan.textContent = message;

    const tsSpan = document.createElement("span");
    tsSpan.className = "event-time";
    tsSpan.textContent = nowTimeStr();

    li.appendChild(msgSpan);
    li.appendChild(tsSpan);
    el.eventList.prepend(li);

    while (el.eventList.children.length > 18) {
      el.eventList.removeChild(el.eventList.lastChild);
    }
  }

  function appendSerialPacket(packet) {
    const line = document.createElement("div");
    line.className = "serial-line";

    const ts = document.createElement("span");
    ts.className = "serial-ts";
    ts.textContent = `[${nowTimeStr()}]`;

    const payload = document.createElement("span");
    payload.textContent = JSON.stringify(packet);

    line.appendChild(ts);
    line.appendChild(payload);
    el.serialConsole.appendChild(line);

    while (el.serialConsole.children.length > 40) {
      el.serialConsole.removeChild(el.serialConsole.firstChild);
    }
    el.serialConsole.scrollTop = el.serialConsole.scrollHeight;
  }

  // --- Trash Drop & Ultrasonic Wave Spawning ---
  function dropTrash(binKey, increment = 8) {
    const bin = state[binKey];
    if (bin.targetLevel >= 100) {
      logEvent(`${binKey === "wet" ? "Wet" : "Dry"} bin overflow prevented — empty bin first!`, "FULL");
      return;
    }

    bin.lidTimer = 0.9; // Open lid smoothly
    bin.targetLevel = Math.min(100, Math.round(bin.targetLevel + increment));
    state.itemsDisposed += 1;
    el.itemsDisposedText.textContent = String(state.itemsDisposed);

    bin.particles.push({
      rx: 0.25 + Math.random() * 0.5,
      yOffset: -55,
      vy: 120,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 6,
      kind: Math.floor(Math.random() * 3)
    });

    if (binKey === "wet") {
      el.wetSlider.value = String(bin.targetLevel);
      el.wetSliderLabel.textContent = `${bin.targetLevel}%`;
    } else {
      el.drySlider.value = String(bin.targetLevel);
      el.drySliderLabel.textContent = `${bin.targetLevel}%`;
    }
  }

  function emptyBin(binKey, silent = false) {
    const bin = state[binKey];
    bin.targetLevel = 0;
    bin.particles = [];
    if (binKey === "wet") {
      el.wetSlider.value = "0";
      el.wetSliderLabel.textContent = "0%";
    } else {
      el.drySlider.value = "0";
      el.drySliderLabel.textContent = "0%";
    }
    if (!silent) {
      state.collectionsTriggered += 1;
      el.collectionsCountText.textContent = String(state.collectionsTriggered);
      logEvent(`${binKey === "wet" ? "Wet (Organic)" : "Dry (Recyclable)"} bin emptied & reset to 0%.`);
    }
  }

  function spawnUltrasonicWave(binKey) {
    const bin = state[binKey];
    // Limit wave count for cleanliness
    if (bin.waves.length > 6) bin.waves.shift();
    bin.waves.push({
      progress: 0, // 0..1 downward, then reflects
      dir: 1,      // 1 = TX down, -1 = RX echo up
      alpha: 1
    });
  }

  // --- Telemetry Evaluation (runs every 500ms simulated cycle) ---
  function runTelemetrySample() {
    state.cycleCount += 1;
    el.cycleCountText.textContent = String(state.cycleCount);

    const wetPct = Math.round(state.wet.level);
    const dryPct = Math.round(state.dry.level);
    const wetCm = pctToDistanceCm(wetPct);
    const dryCm = pctToDistanceCm(dryPct);
    const wetStatus = getStatusFromPct(wetPct);
    const dryStatus = getStatusFromPct(dryPct);

    // Emit ultrasonic TX pulses visually on both sensors
    spawnUltrasonicWave("wet");
    spawnUltrasonicWave("dry");

    // Check status transitions for Event Log
    if (wetStatus !== state.wet.status) {
      if (wetStatus === "FULL") logEvent(`ALERT: Wet Bin reached ${wetPct}% (FULL)!`, "FULL");
      else if (wetStatus === "WARN") logEvent(`Notice: Wet Bin at ${wetPct}% (Warning).`, "WARN");
      else logEvent(`Wet Bin returned to NORMAL (${wetPct}%).`);
    }
    if (dryStatus !== state.dry.status) {
      if (dryStatus === "FULL") logEvent(`ALERT: Dry Bin reached ${dryPct}% (FULL)!`, "FULL");
      else if (dryStatus === "WARN") logEvent(`Notice: Dry Bin at ${dryPct}% (Warning).`, "WARN");
      else logEvent(`Dry Bin returned to NORMAL (${dryPct}%).`);
    }

    state.wet.status = wetStatus;
    state.dry.status = dryStatus;

    updateDashboardUI(wetPct, wetCm, wetStatus, dryPct, dryCm, dryStatus);

    // Push to history for chart
    state.history.push({ wet: wetPct, dry: dryPct });
    if (state.history.length > 60) state.history.shift();
    drawTrendChart();

    // Serial JSON Packet
    appendSerialPacket({
      wet_cm: wetCm,
      wet_pct: wetPct,
      wet_status: wetStatus,
      dry_cm: dryCm,
      dry_pct: dryPct,
      dry_status: dryStatus
    });

    if (wetStatus === "FULL" || dryStatus === "FULL") {
      playBuzzerBeep();
    }
  }

  function applyBadgeStyle(badgeEl, status) {
    badgeEl.classList.remove("status-ok", "status-warn", "status-full");
    if (status === "FULL") {
      badgeEl.classList.add("status-full");
      badgeEl.textContent = "FULL • EMPTY";
    } else if (status === "WARN") {
      badgeEl.classList.add("status-warn");
      badgeEl.textContent = "WARNING";
    } else {
      badgeEl.classList.add("status-ok");
      badgeEl.textContent = "NORMAL";
    }
  }

  function updateDashboardUI(wetPct, wetCm, wetStatus, dryPct, dryCm, dryStatus) {
    // KPI Cards
    el.wetPctValue.textContent = `${wetPct}%`;
    el.wetDistValue.textContent = `${wetCm.toFixed(1)} cm`;
    el.wetFreeValue.textContent = `${100 - wetPct}%`;
    el.wetProgressBar.style.width = `${wetPct}%`;
    applyBadgeStyle(el.wetBadge, wetStatus);

    el.dryPctValue.textContent = `${dryPct}%`;
    el.dryDistValue.textContent = `${dryCm.toFixed(1)} cm`;
    el.dryFreeValue.textContent = `${100 - dryPct}%`;
    el.dryProgressBar.style.width = `${dryPct}%`;
    applyBadgeStyle(el.dryBadge, dryStatus);

    // Progress bar colors when critical
    el.wetProgressBar.style.background =
      wetStatus === "FULL" ? "linear-gradient(90deg, #dc2626, #f87171)" :
      wetStatus === "WARN" ? "linear-gradient(90deg, #d97706, #fbbf24)" :
      "linear-gradient(90deg, #059669, #34d399)";

    el.dryProgressBar.style.background =
      dryStatus === "FULL" ? "linear-gradient(90deg, #dc2626, #f87171)" :
      dryStatus === "WARN" ? "linear-gradient(90deg, #d97706, #fbbf24)" :
      "linear-gradient(90deg, #0284c7, #38bdf8)";

    // 16x2 I2C LCD Mirror
    el.lcdLine1.textContent = formatLcdRow("WET", wetPct, wetStatus);
    el.lcdLine2.textContent = formatLcdRow("DRY", dryPct, dryStatus);

    // LEDs
    el.ledWetG.classList.toggle("on", wetStatus === "OK");
    el.ledWetY.classList.toggle("on", wetStatus === "WARN");
    el.ledWetR.classList.toggle("on", wetStatus === "FULL");

    el.ledDryG.classList.toggle("on", dryStatus === "OK");
    el.ledDryY.classList.toggle("on", dryStatus === "WARN");
    el.ledDryR.classList.toggle("on", dryStatus === "FULL");

    // Buzzer & Priority
    const anyFull = wetStatus === "FULL" || dryStatus === "FULL";
    const anyWarn = wetStatus === "WARN" || dryStatus === "WARN";

    el.buzzerStrip.classList.toggle("active", anyFull);
    el.buzzerBadge.textContent = anyFull ? "BUZZER: BEEPING" : "BUZZER: IDLE";
    el.buzzerBadge.style.color = anyFull ? "#fca5a5" : "#cbd5e1";
    el.buzzerBadge.style.background = anyFull ? "rgba(239,68,68,0.22)" : "rgba(148,163,184,0.14)";

    if (anyFull) {
      el.buzzerSub.textContent = "ACTIVE 2.4 kHz ALERT — Threshold ≥ 85% exceeded!";
      el.priorityChip.textContent = "PRIORITY: HIGH";
      el.priorityChip.style.color = "#fca5a5";
      el.priorityChip.style.background = "rgba(239,68,68,0.22)";
    } else if (anyWarn) {
      el.buzzerSub.textContent = "Standby — bin approaching full capacity (≥ 60%)";
      el.priorityChip.textContent = "PRIORITY: MEDIUM";
      el.priorityChip.style.color = "#fde68a";
      el.priorityChip.style.background = "rgba(245,158,11,0.2)";
    } else {
      el.buzzerSub.textContent = "Standby — both bins below 85% threshold";
      el.priorityChip.textContent = "PRIORITY: LOW";
      el.priorityChip.style.color = "#6ee7b7";
      el.priorityChip.style.background = "rgba(16,185,129,0.16)";
    }

    // Arduino Pin Micro-readouts
    el.pinD2.textContent = state.cycleCount % 2 === 0 ? "HIGH 10µs" : "READY";
    el.pinD3.textContent = `${distanceToEchoUs(wetCm)} µs`;
    el.pinD7.textContent = state.cycleCount % 2 === 0 ? "HIGH 10µs" : "READY";
    el.pinD8.textContent = `${distanceToEchoUs(dryCm)} µs`;
  }

  // --- Animated Simulation Canvas Drawing ---
  function drawWasteItem(ctx, x, y, rot, kind, isWet) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    if (isWet) {
      if (kind === 0) {
        // Apple / fruit scrap
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#84cc16";
        ctx.fillRect(-1, -10, 3, 5);
      } else if (kind === 1) {
        // Organic leaf / peel
        ctx.fillStyle = "#84cc16";
        ctx.beginPath();
        ctx.ellipse(0, 0, 10, 4.5, 0.3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Food scrap / compost blob
        ctx.fillStyle = "#d97706";
        ctx.beginPath();
        ctx.roundRect(-8, -5, 16, 10, 4);
        ctx.fill();
      }
    } else {
      if (kind === 0) {
        // Plastic bottle
        ctx.fillStyle = "#7dd3fc";
        ctx.beginPath();
        ctx.roundRect(-5, -10, 10, 18, 3);
        ctx.fill();
        ctx.fillStyle = "#0284c7";
        ctx.fillRect(-3, -13, 6, 4);
      } else if (kind === 1) {
        // Crumpled paper / cardboard
        ctx.fillStyle = "#e2e8f0";
        ctx.beginPath();
        ctx.roundRect(-8, -6, 16, 12, 2);
        ctx.fill();
      } else {
        // Soda can
        ctx.fillStyle = "#f43f5e";
        ctx.beginPath();
        ctx.roundRect(-6, -8, 12, 16, 2);
        ctx.fill();
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(-6, -8, 12, 3);
      }
    }
    ctx.restore();
  }

  function drawSingleBin(ctx, config) {
    const {
      x, y, w, h, bin, title, subtitle, primaryColor, fillDark, fillLight, isWet
    } = config;

    const pct = bin.level;
    const status = getStatusFromPct(pct);
    const distCm = pctToDistanceCm(pct);

    const interiorTop = y + 26; // just below sensor module
    const interiorBottom = y + h - 8;
    const interiorHeight = interiorBottom - interiorTop;
    const fillHeight = (pct / 100) * (interiorHeight - 16); // leaves 4cm deadzone at top
    const surfaceY = interiorBottom - fillHeight;

    // Bin Title (positioned clear of lid swing arc)
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 14px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(title, x + w / 2, 24);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 11px Inter, Segoe UI, sans-serif";
    ctx.fillText(subtitle, x + w / 2, 41);

    // Outer Bin Body (Cutaway)
    ctx.save();
    ctx.fillStyle = "#0b1426";
    ctx.strokeStyle = status === "FULL" ? "#ef4444" : primaryColor;
    ctx.lineWidth = status === "FULL" ? 2.5 : 1.8;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();

    // Clip interior for trash fill & waves
    ctx.beginPath();
    ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 8);
    ctx.clip();

    // Subtle interior ruler ticks
    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 1;
    for (let t = 20; t <= 80; t += 20) {
      const ty = interiorBottom - (t / 100) * (interiorHeight - 16);
      ctx.beginPath();
      ctx.moveTo(x + 6, ty);
      ctx.lineTo(x + 18, ty);
      ctx.stroke();
    }

    // Warning (60%) & Full (85%) dashed threshold guides
    const warnY = interiorBottom - (WARNING_THRESHOLD / 100) * (interiorHeight - 16);
    const fullY = interiorBottom - (FULL_THRESHOLD / 100) * (interiorHeight - 16);

    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "rgba(245, 158, 11, 0.45)";
    ctx.beginPath();
    ctx.moveTo(x + 8, warnY);
    ctx.lineTo(x + w - 8, warnY);
    ctx.stroke();

    ctx.strokeStyle = "rgba(239, 68, 68, 0.55)";
    ctx.beginPath();
    ctx.moveTo(x + 8, fullY);
    ctx.lineTo(x + w - 8, fullY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = "600 10px Consolas, monospace";
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(251, 191, 36, 0.85)";
    ctx.fillText("60% WARN", x + w - 10, warnY - 4);
    ctx.fillStyle = "rgba(248, 113, 113, 0.95)";
    ctx.fillText("85% FULL", x + w - 10, fullY - 4);

    // Trash Fill Mass
    if (fillHeight > 2) {
      const grad = ctx.createLinearGradient(0, surfaceY, 0, interiorBottom);
      grad.addColorStop(0, fillLight);
      grad.addColorStop(1, fillDark);
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.moveTo(x + 4, interiorBottom);
      ctx.lineTo(x + 4, surfaceY);
      // Slight wavy organic surface
      const waveAmp = 3.5;
      for (let wx = 0; wx <= w - 8; wx += 14) {
        const wy = surfaceY + Math.sin((wx * 0.08) + state.pulsePhase * 1.6) * waveAmp;
        ctx.lineTo(x + 4 + wx, wy);
      }
      ctx.lineTo(x + w - 4, interiorBottom);
      ctx.closePath();
      ctx.fill();

      // Settled items visible inside waste layer
      ctx.globalAlpha = 0.65;
      for (const item of bin.settledItems) {
        const ix = x + 16 + item.rx * (w - 32);
        const iy = surfaceY + 10 + item.ry * Math.max(4, fillHeight - 16);
        if (iy < interiorBottom - 6 && iy > surfaceY + 4) {
          drawWasteItem(ctx, ix, iy, item.rot, item.kind, isWet);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Falling Trash Particles
    for (const p of bin.particles) {
      const px = x + 18 + p.rx * (w - 36);
      const py = y + p.yOffset;
      drawWasteItem(ctx, px, py, p.rot, p.kind, isWet);
    }

    // Ultrasonic Distance Measurement Line (Sensor -> Trash Surface)
    const sensorCenterX = x + w / 2;
    const sensorBottomY = y + 25;

    ctx.strokeStyle = "rgba(226, 232, 240, 0.45)";
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(sensorCenterX, sensorBottomY);
    ctx.lineTo(sensorCenterX, surfaceY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Ultrasonic Wave Arcs (TX Down & RX Echo Up)
    for (const wave of bin.waves) {
      const travelDist = Math.max(24, surfaceY - sensorBottomY);
      const wy = sensorBottomY + wave.progress * travelDist;
      const spread = 14 + wave.progress * 28;

      ctx.save();
      ctx.globalAlpha = Math.max(0.15, wave.alpha);
      ctx.strokeStyle = wave.dir === 1 ? primaryColor : "#fbbf24";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      if (wave.dir === 1) {
        // Downward TX wave
        ctx.arc(sensorCenterX, wy - spread * 0.45, spread, 0.28 * Math.PI, 0.72 * Math.PI);
      } else {
        // Upward RX echo wave
        ctx.arc(sensorCenterX, wy + spread * 0.45, spread, 1.28 * Math.PI, 1.72 * Math.PI);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Distance Callout Pill in Air Gap
    const midAirY = Math.max(sensorBottomY + 22, (sensorBottomY + surfaceY) / 2);
    ctx.fillStyle = "rgba(8, 13, 23, 0.85)";
    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(sensorCenterX - 42, midAirY - 12, 84, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "700 11px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(`${distCm.toFixed(1)} cm`, sensorCenterX, midAirY + 3);

    // HC-SR04 Ultrasonic Sensor Module under Lid
    ctx.fillStyle = "#1e3a5f";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(sensorCenterX - 42, y + 6, 84, 18, 4);
    ctx.fill();
    ctx.stroke();

    // Two transducer eyes (T & R)
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(sensorCenterX - 20, y + 15, 6, 0, Math.PI * 2);
    ctx.arc(sensorCenterX + 20, y + 15, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 8px Consolas, monospace";
    ctx.fillText("HC-SR04", sensorCenterX, y + 18);

    ctx.restore();

    // Animated Hinged Lid on Top
    ctx.save();
    ctx.translate(x - 4, y);
    ctx.rotate(-bin.lidAngle);
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = primaryColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(0, -14, w + 8, 14, 6);
    ctx.fill();
    ctx.stroke();

    // Status LED Dome mounted on the lid
    const ledColor =
      status === "FULL" ? "#ef4444" : status === "WARN" ? "#eab308" : "#22c55e";
    ctx.fillStyle = ledColor;
    ctx.shadowColor = ledColor;
    ctx.shadowBlur = status === "FULL" ? 16 : 10;
    ctx.beginPath();
    ctx.arc((w + 8) / 2, -16, 6, Math.PI, 0);
    ctx.fill();
    ctx.restore();

    // Bottom Percentage Readout
    ctx.fillStyle = status === "FULL" ? "#fca5a5" : "#f1f5f9";
    ctx.font = "800 15px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${Math.round(pct)}% FULL (${status})`, x + w / 2, y + h + 24);
  }

  function drawCenterArduinoHub(ctx, cx, cy, wetY, dryY) {
    // Signal wires from Arduino Hub to each bin sensor
    const pulse = (Math.sin(state.pulsePhase * 4) + 1) / 2;

    ctx.save();
    // Left wire (to Wet Bin)
    ctx.strokeStyle = `rgba(16, 185, 129, ${0.4 + pulse * 0.5})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - 58, cy - 25);
    ctx.lineTo(cx - 95, cy - 25);
    ctx.lineTo(cx - 95, wetY + 15);
    ctx.lineTo(cx - 122, wetY + 15);
    ctx.stroke();

    // Right wire (to Dry Bin)
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.4 + pulse * 0.5})`;
    ctx.beginPath();
    ctx.moveTo(cx + 58, cy - 25);
    ctx.lineTo(cx + 95, cy - 25);
    ctx.lineTo(cx + 95, dryY + 15);
    ctx.lineTo(cx + 122, dryY + 15);
    ctx.stroke();

    // Arduino Uno Mini Board Box
    ctx.fillStyle = "#0e3b56";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - 58, cy - 58, 116, 130, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e0f2fe";
    ctx.font = "700 11px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("ARDUINO UNO", cx, cy - 36);

    ctx.fillStyle = "#7dd3fc";
    ctx.font = "600 9.5px Consolas, monospace";
    ctx.fillText("TRIG/ECHO LOOP", cx, cy - 20);

    // Mini Status Matrix inside board
    const wetPct = Math.round(state.wet.level);
    const dryPct = Math.round(state.dry.level);
    ctx.fillStyle = "#061523";
    ctx.beginPath();
    ctx.roundRect(cx - 46, cy - 8, 92, 42, 5);
    ctx.fill();

    ctx.fillStyle = "#86efac";
    ctx.font = "700 10.5px Consolas, monospace";
    ctx.fillText(`W:${String(wetPct).padStart(3)}% ${getStatusFromPct(wetPct)}`, cx, cy + 9);
    ctx.fillText(`D:${String(dryPct).padStart(3)}% ${getStatusFromPct(dryPct)}`, cx, cy + 25);

    // Buzzer indicator inside hub
    const alertActive = wetPct >= FULL_THRESHOLD || dryPct >= FULL_THRESHOLD;
    ctx.fillStyle = alertActive ? "#ef4444" : "#334155";
    ctx.beginPath();
    ctx.arc(cx, cy + 52, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 8px Inter, sans-serif";
    ctx.fillText(alertActive ? "ALARM" : "BZR", cx, cy + 55);

    ctx.restore();
  }

  function renderSimulationCanvas() {
    const w = el.simCanvas.width;
    const h = el.simCanvas.height;
    simCtx.clearRect(0, 0, w, h);

    // Background Grid
    simCtx.fillStyle = "#070d18";
    simCtx.fillRect(0, 0, w, h);
    simCtx.strokeStyle = "rgba(148, 163, 184, 0.06)";
    simCtx.lineWidth = 1;
    for (let gx = 0; gx < w; gx += 32) {
      simCtx.beginPath();
      simCtx.moveTo(gx, 0);
      simCtx.lineTo(gx, h);
      simCtx.stroke();
    }
    for (let gy = 0; gy < h; gy += 32) {
      simCtx.beginPath();
      simCtx.moveTo(0, gy);
      simCtx.lineTo(w, gy);
      simCtx.stroke();
    }

    // Floor platform
    simCtx.fillStyle = "#0f1a2d";
    simCtx.fillRect(24, 386, w - 48, 8);

    // Draw Wet Bin (Left)
    drawSingleBin(simCtx, {
      x: 56,
      y: 120,
      w: 242,
      h: 266,
      bin: state.wet,
      title: "BIN 01: WET / ORGANIC",
      subtitle: "Sensor: HC-SR04 (D2/D3) • LEDs D4–D6",
      primaryColor: "#10b981",
      fillLight: "rgba(16, 185, 129, 0.85)",
      fillDark: "rgba(6, 78, 59, 0.95)",
      isWet: true
    });

    // Draw Dry Bin (Right)
    drawSingleBin(simCtx, {
      x: 542,
      y: 120,
      w: 242,
      h: 266,
      bin: state.dry,
      title: "BIN 02: DRY / RECYCLABLE",
      subtitle: "Sensor: HC-SR04 (D7/D8) • LEDs D9–D11",
      primaryColor: "#38bdf8",
      fillLight: "rgba(56, 189, 248, 0.82)",
      fillDark: "rgba(12, 74, 110, 0.95)",
      isWet: false
    });

    // Draw Center Arduino Uno Hub
    drawCenterArduinoHub(simCtx, w / 2, 232, 120, 120);
  }

  // --- Time-Series Chart Canvas ---
  function drawTrendChart() {
    const w = el.trendCanvas.width;
    const h = el.trendCanvas.height;
    const padL = 40;
    const padR = 14;
    const padT = 16;
    const padB = 24;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    trendCtx.clearRect(0, 0, w, h);
    trendCtx.fillStyle = "#070d18";
    trendCtx.fillRect(0, 0, w, h);

    // Horizontal Grid & Labels
    const ticks = [0, 25, 60, 85, 100];
    trendCtx.font = "600 10px Consolas, monospace";
    trendCtx.textAlign = "right";

    for (const t of ticks) {
      const gy = padT + plotH - (t / 100) * plotH;
      trendCtx.strokeStyle =
        t === 85 ? "rgba(239, 68, 68, 0.45)" :
        t === 60 ? "rgba(245, 158, 11, 0.35)" :
        "rgba(148, 163, 184, 0.12)";
      trendCtx.setLineDash(t === 85 || t === 60 ? [4, 4] : []);
      trendCtx.beginPath();
      trendCtx.moveTo(padL, gy);
      trendCtx.lineTo(w - padR, gy);
      trendCtx.stroke();
      trendCtx.setLineDash([]);

      trendCtx.fillStyle = t === 85 ? "#fca5a5" : "#94a3b8";
      trendCtx.fillText(`${t}%`, padL - 6, gy + 3);
    }

    if (state.history.length < 2) return;

    function plotSeries(key, strokeColor, fillColor) {
      trendCtx.beginPath();
      state.history.forEach((pt, idx) => {
        const px = padL + (idx / Math.max(1, state.history.length - 1)) * plotW;
        const py = padT + plotH - (pt[key] / 100) * plotH;
        if (idx === 0) trendCtx.moveTo(px, py);
        else trendCtx.lineTo(px, py);
      });
      trendCtx.strokeStyle = strokeColor;
      trendCtx.lineWidth = 2.4;
      trendCtx.stroke();

      // Area under curve
      const lastX = padL + plotW;
      trendCtx.lineTo(lastX, padT + plotH);
      trendCtx.lineTo(padL, padT + plotH);
      trendCtx.closePath();
      trendCtx.fillStyle = fillColor;
      trendCtx.fill();
    }

    plotSeries("wet", "#10b981", "rgba(16, 185, 129, 0.12)");
    plotSeries("dry", "#38bdf8", "rgba(56, 189, 248, 0.10)");
  }

  // --- Main Animation & Physics Loop ---
  function updatePhysics(dt) {
    state.pulsePhase += dt * state.speed;

    ["wet", "dry"].forEach((key) => {
      const bin = state[key];
      // Smoothly interpolate fill level towards targetLevel
      bin.level += (bin.targetLevel - bin.level) * Math.min(1, dt * 6 * state.speed);

      // Lid animation
      if (bin.lidTimer > 0) {
        bin.lidTimer = Math.max(0, bin.lidTimer - dt * state.speed);
        bin.lidAngle += (0.28 - bin.lidAngle) * Math.min(1, dt * 10);
      } else {
        bin.lidAngle += (0 - bin.lidAngle) * Math.min(1, dt * 8);
      }

      // Falling particles
      const interiorTop = 26;
      const interiorBottom = 258;
      const fillHeight = (bin.level / 100) * (interiorBottom - interiorTop - 16);
      const surfaceOffsetY = interiorBottom - fillHeight;

      for (let i = bin.particles.length - 1; i >= 0; i--) {
        const p = bin.particles[i];
        p.vy += 420 * dt * state.speed;
        p.yOffset += p.vy * dt * state.speed;
        p.rot += p.vrot * dt * state.speed;
        if (p.yOffset >= surfaceOffsetY) {
          bin.particles.splice(i, 1);
        }
      }

      // Ultrasonic waves TX -> Bounce -> RX
      for (let i = bin.waves.length - 1; i >= 0; i--) {
        const wv = bin.waves[i];
        const waveSpeed = 2.6 * state.speed;
        if (wv.dir === 1) {
          wv.progress += dt * waveSpeed;
          if (wv.progress >= 1) {
            wv.progress = 1;
            wv.dir = -1; // Reflect off trash surface
          }
        } else {
          wv.progress -= dt * waveSpeed;
          wv.alpha -= dt * 0.7;
          if (wv.progress <= 0 || wv.alpha <= 0) {
            bin.waves.splice(i, 1);
          }
        }
      }
    });

    // Auto-fill simulation drops waste periodically
    if (state.autoFill && !state.webSerialConnected) {
      state.autoDropAccumulator += dt * state.speed;
      if (state.autoDropAccumulator >= 2.2) {
        state.autoDropAccumulator = 0;
        const targetBin = Math.random() < 0.5 ? "wet" : "dry";
        if (state[targetBin].targetLevel < 96) {
          dropTrash(targetBin, 5 + Math.floor(Math.random() * 6));
        } else {
          // Auto-dispatch truck after bin sits full for a cycle
          if (Math.random() < 0.35) {
            emptyBin(targetBin);
          }
        }
      }
    }

    // Telemetry cycle every 500ms (scaled by speed)
    if (!state.webSerialConnected) {
      state.sampleAccumulator += dt * 1000 * state.speed;
      if (state.sampleAccumulator >= BASE_SAMPLE_MS) {
        state.sampleAccumulator = 0;
        runTelemetrySample();
      }
    }
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - state.lastFrameTime) / 1000);
    state.lastFrameTime = now;

    if (!state.paused) {
      updatePhysics(dt);
    }
    renderSimulationCanvas();
    requestAnimationFrame(frame);
  }

  // --- Web Serial API (Real Arduino USB Connection) ---
  async function connectWebSerial() {
    if (!("serial" in navigator)) {
      logEvent("Web Serial API requires Chrome or Edge over localhost/HTTPS.", "WARN");
      return;
    }
    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: 9600 });
      state.webSerialConnected = true;
      el.connectionLabel.textContent = "Arduino USB Connected (9600 baud)";
      logEvent("Connected to physical Arduino Uno over USB Serial.");

      const decoder = new TextDecoderStream();
      port.readable.pipeTo(decoder.writable);
      const reader = decoder.readable.getReader();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const raw of lines) {
          const trimmed = raw.trim();
          if (!trimmed.startsWith("{")) continue;
          try {
            const data = JSON.parse(trimmed);
            if (typeof data.wet_pct === "number" && typeof data.dry_pct === "number") {
              state.wet.targetLevel = data.wet_pct;
              state.dry.targetLevel = data.dry_pct;
              state.wet.level = data.wet_pct;
              state.dry.level = data.dry_pct;
              runTelemetrySample();
            }
          } catch (_) {
            // Skip partial serial lines
          }
        }
      }
    } catch (err) {
      logEvent(`USB Serial connection cancelled or unavailable (${err.message}).`);
    }
  }

  // --- Tab Navigation ---
  function initTabs() {
    const tabBtns = document.querySelectorAll(".tab-btn");
    const panels = document.querySelectorAll(".tab-panel");
    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        tabBtns.forEach((b) => {
          const active = b === btn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        });
        panels.forEach((p) => {
          p.classList.toggle("active", p.id === `tab-${target}`);
        });
      });
    });
  }

  // --- Bind UI Events ---
  function initControls() {
    el.btnThrowWet.addEventListener("click", () => dropTrash("wet", 9));
    el.btnThrowDry.addEventListener("click", () => dropTrash("dry", 9));

    el.btnEmptyWet.addEventListener("click", () => emptyBin("wet"));
    el.btnEmptyDry.addEventListener("click", () => emptyBin("dry"));
    el.btnEmptyAll.addEventListener("click", () => {
      emptyBin("wet", true);
      emptyBin("dry", true);
      state.collectionsTriggered += 1;
      el.collectionsCountText.textContent = String(state.collectionsTriggered);
      logEvent("Collection Truck dispatched — both Wet & Dry bins emptied.");
    });

    el.btnFillWetFull.addEventListener("click", () => {
      state.wet.targetLevel = 92;
      el.wetSlider.value = "92";
      el.wetSliderLabel.textContent = "92%";
    });

    el.btnFillDryFull.addEventListener("click", () => {
      state.dry.targetLevel = 92;
      el.drySlider.value = "92";
      el.drySliderLabel.textContent = "92%";
    });

    el.wetSlider.addEventListener("input", (e) => {
      const val = Number(e.target.value);
      state.wet.targetLevel = val;
      el.wetSliderLabel.textContent = `${val}%`;
    });

    el.drySlider.addEventListener("input", (e) => {
      const val = Number(e.target.value);
      state.dry.targetLevel = val;
      el.drySliderLabel.textContent = `${val}%`;
    });

    el.speedSlider.addEventListener("input", (e) => {
      state.speed = Number(e.target.value);
      el.speedLabel.textContent = `${state.speed.toFixed(1)}×`;
      el.sampleRateText.textContent = `${Math.round(BASE_SAMPLE_MS / state.speed)} ms`;
    });

    el.btnAutoFill.addEventListener("click", () => {
      state.autoFill = !state.autoFill;
      el.btnAutoFill.setAttribute("aria-pressed", String(state.autoFill));
      el.btnAutoFill.textContent = `Auto-Fill: ${state.autoFill ? "ON" : "OFF"}`;
    });

    el.btnPauseSim.addEventListener("click", () => {
      state.paused = !state.paused;
      el.btnPauseSim.textContent = state.paused ? "Resume Simulation" : "Pause Simulation";
    });

    el.btnAudioToggle.addEventListener("click", () => {
      state.audioEnabled = !state.audioEnabled;
      el.btnAudioToggle.setAttribute("aria-pressed", String(state.audioEnabled));
      el.audioIcon.textContent = state.audioEnabled ? "🔊" : "🔇";
      el.audioLabel.textContent = state.audioEnabled ? "Buzzer Sound ON" : "Buzzer Muted";
    });

    el.btnWebSerial.addEventListener("click", connectWebSerial);

    el.btnClearSerial.addEventListener("click", () => {
      el.serialConsole.innerHTML = "";
    });

    // Arduino Code Tab Actions
    el.arduinoCodeBlock.textContent = ARDUINO_SKETCH;

    el.btnCopyCode.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(ARDUINO_SKETCH);
        el.btnCopyCode.textContent = "Copied!";
        setTimeout(() => { el.btnCopyCode.textContent = "Copy Code"; }, 1600);
      } catch (_) {
        el.btnCopyCode.textContent = "Copy failed";
      }
    });

    el.btnDownloadCode.addEventListener("click", () => {
      const blob = new Blob([ARDUINO_SKETCH], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "smart_dual_bin.ino";
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  // --- Boot ---
  initTabs();
  initControls();
  logEvent("Smart Dual-Bin Simulation initialized. Sensors locked.");
  runTelemetrySample();
  requestAnimationFrame(frame);
})();
