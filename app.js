(() => {
  "use strict";

  // --- Hardware Constants (matching arduino/smart_dual_bin.ino) ---
  const BIN_DEPTH_CM = 40.0;
  const MIN_DIST_CM = 4.0;
  const DEFAULT_THRESHOLD_CM = 10.0; // Rubbish within 10 cm triggers Red LED
  const BASE_CYCLE_MS = 650;

  const SKETCH_SOURCE = `/*
 * Smart Dual-Bin Trash Level Indicator Using Arduino Nano
 * Dept. of CSE, BMS Institute of Technology & Management (EVS Project)
 */

const int BIN1_TRIG_PIN = 2;
const int BIN1_ECHO_PIN = 3;
const int BIN1_RED_LED  = 4;

const int BIN2_TRIG_PIN = 7;
const int BIN2_ECHO_PIN = 8;
const int BIN2_RED_LED  = 9;

const float THRESHOLD_CM = 10.0; // Red LED turns ON when rubbish <= 10 cm

float readDistanceCm(int trigPin, int echoPin) {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  long duration = pulseIn(echoPin, HIGH, 30000);
  if (duration == 0) return 40.0;
  return (duration * 0.034f) / 2.0f;
}

void setup() {
  Serial.begin(9600);
  pinMode(BIN1_TRIG_PIN, OUTPUT); pinMode(BIN1_ECHO_PIN, INPUT); pinMode(BIN1_RED_LED, OUTPUT);
  pinMode(BIN2_TRIG_PIN, OUTPUT); pinMode(BIN2_ECHO_PIN, INPUT); pinMode(BIN2_RED_LED, OUTPUT);
  Serial.println("Smart Dual-Bin Trash Level Indicator Initialized");
}

void loop() {
  float dist1 = readDistanceCm(BIN1_TRIG_PIN, BIN1_ECHO_PIN);
  float dist2 = readDistanceCm(BIN2_TRIG_PIN, BIN2_ECHO_PIN);

  bool bin1Full = (dist1 <= THRESHOLD_CM);
  bool bin2Full = (dist2 <= THRESHOLD_CM);

  digitalWrite(BIN1_RED_LED, bin1Full ? HIGH : LOW);
  digitalWrite(BIN2_RED_LED, bin2Full ? HIGH : LOW);

  Serial.print("Bin 1: "); Serial.print(dist1, 1);
  Serial.print(" cm [");   Serial.print(bin1Full ? "FULL - RED LED ON" : "OK");
  Serial.print("]  |  Bin 2: "); Serial.print(dist2, 1);
  Serial.print(" cm [");   Serial.print(bin2Full ? "FULL - RED LED ON" : "OK");
  Serial.println("]");
  delay(500);
}`;

  // --- Simulation State ---
  const state = {
    bin1: {
      distCm: 25.6,
      targetDistCm: 25.6,
      lidAngle: 0,
      lidTimer: 0,
      wasFull: false,
      drops: []
    },
    bin2: {
      distCm: 18.4,
      targetDistCm: 18.4,
      lidAngle: 0,
      lidTimer: 0,
      wasFull: false,
      drops: []
    },
    thresholdCm: DEFAULT_THRESHOLD_CM,
    wetDryMode: false,
    soundEnabled: false,
    wavePhase: 0,
    cycleCount: 0,
    alertCount: 0,
    emptyCount: 0,
    autoFill: true,
    paused: false,
    speed: 1.0,
    webSerialConnected: false,
    history: [], // { d1, d2 }
    logRows: [], // { ts, d1, l1, d2, l2 }
    lastTime: performance.now(),
    cycleTimerMs: 0,
    autoDropTimerSec: 0
  };

  // --- DOM References ---
  const el = {
    simCanvas: document.getElementById("simCanvas"),
    chartCanvas: document.getElementById("chartCanvas"),
    simStateTag: document.getElementById("simStateTag"),
    btnBinPreset: document.getElementById("btnBinPreset"),
    btnSoundToggle: document.getElementById("btnSoundToggle"),
    btnWebSerial: document.getElementById("btnWebSerial"),
    bin1CardLabel: document.getElementById("bin1CardLabel"),
    bin1LedPill: document.getElementById("bin1LedPill"),
    bin1DistText: document.getElementById("bin1DistText"),
    bin1ThreshSub: document.getElementById("bin1ThreshSub"),
    bin1PctText: document.getElementById("bin1PctText"),
    bin1EchoText: document.getElementById("bin1EchoText"),
    bin1Bar: document.getElementById("bin1Bar"),
    bin2CardLabel: document.getElementById("bin2CardLabel"),
    bin2LedPill: document.getElementById("bin2LedPill"),
    bin2DistText: document.getElementById("bin2DistText"),
    bin2ThreshSub: document.getElementById("bin2ThreshSub"),
    bin2PctText: document.getElementById("bin2PctText"),
    bin2EchoText: document.getElementById("bin2EchoText"),
    bin2Bar: document.getElementById("bin2Bar"),
    cycleNumText: document.getElementById("cycleNumText"),
    nanoThreshText: document.getElementById("nanoThreshText"),
    pinD4State: document.getElementById("pinD4State"),
    pinD9State: document.getElementById("pinD9State"),
    alertCountText: document.getElementById("alertCountText"),
    emptyCountText: document.getElementById("emptyCountText"),
    btnAddBin1: document.getElementById("btnAddBin1"),
    btnAddBin2: document.getElementById("btnAddBin2"),
    btnPauseSim: document.getElementById("btnPauseSim"),
    bin1Slider: document.getElementById("bin1Slider"),
    bin1SliderVal: document.getElementById("bin1SliderVal"),
    bin2Slider: document.getElementById("bin2Slider"),
    bin2SliderVal: document.getElementById("bin2SliderVal"),
    threshSlider: document.getElementById("threshSlider"),
    threshSliderVal: document.getElementById("threshSliderVal"),
    btnResetThresh: document.getElementById("btnResetThresh"),
    speedSlider: document.getElementById("speedSlider"),
    speedText: document.getElementById("speedText"),
    btnEmpty1: document.getElementById("btnEmpty1"),
    btnEmpty2: document.getElementById("btnEmpty2"),
    btnTestFull1: document.getElementById("btnTestFull1"),
    btnTestFull2: document.getElementById("btnTestFull2"),
    btnAutoFill: document.getElementById("btnAutoFill"),
    btnEmptyBoth: document.getElementById("btnEmptyBoth"),
    chartThreshLegend: document.getElementById("chartThreshLegend"),
    serialBox: document.getElementById("serialBox"),
    btnExportCsv: document.getElementById("btnExportCsv"),
    btnClearSerial: document.getElementById("btnClearSerial"),
    calcEchoInput: document.getElementById("calcEchoInput"),
    calcEchoLabel: document.getElementById("calcEchoLabel"),
    calcDurSpan: document.getElementById("calcDurSpan"),
    calcCmSpan: document.getElementById("calcCmSpan"),
    calcDecision: document.getElementById("calcDecision"),
    codeViewer: document.getElementById("codeViewer"),
    btnCopyCode: document.getElementById("btnCopyCode"),
    btnDownloadCode: document.getElementById("btnDownloadCode")
  };

  const simCtx = el.simCanvas.getContext("2d");
  const chartCtx = el.chartCanvas.getContext("2d");

  // --- Helpers ---
  let audioCtx = null;
  function playAlertBeep() {
    if (!state.soundEnabled) return;
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
      }
      if (audioCtx.state === "suspended") audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "square";
      osc.frequency.value = 2400;
      gain.gain.setValueAtTime(0.03, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.13);
    } catch (_) {}
  }

  function getBinNames() {
    return state.wetDryMode ? ["Wet Waste", "Dry Waste"] : ["Bin 1", "Bin 2"];
  }

  function updateThresholdLabels() {
    const t = state.thresholdCm.toFixed(1);
    el.threshSlider.value = String(state.thresholdCm);
    el.threshSliderVal.textContent = `${t} cm`;
    el.nanoThreshText.textContent = `distance ≤ ${t} cm`;
    el.bin1ThreshSub.textContent = `Distance from sensor to rubbish (Threshold: ≤ ${t} cm)`;
    el.bin2ThreshSub.textContent = `Distance from sensor to rubbish (Threshold: ≤ ${t} cm)`;
    el.chartThreshLegend.textContent = `${t} cm Threshold`;
  }

  function updatePresetLabels() {
    const [n1, n2] = getBinNames();
    el.btnBinPreset.textContent = `Mode: ${n1} / ${n2}`;
    el.bin1CardLabel.textContent = `${n1.toUpperCase()} — ULTRASONIC SENSOR 1 (D2 / D3)`;
    el.bin2CardLabel.textContent = `${n2.toUpperCase()} — ULTRASONIC SENSOR 2 (D7 / D8)`;
    el.btnAddBin1.textContent = `+ Add Waste (${n1})`;
    el.btnAddBin2.textContent = `+ Add Waste (${n2})`;
    el.btnEmpty1.textContent = `Empty ${n1} (40 cm)`;
    el.btnEmpty2.textContent = `Empty ${n2} (40 cm)`;
  }

  function distToFillPct(distCm) {
    const usable = BIN_DEPTH_CM - MIN_DIST_CM;
    const pct = ((BIN_DEPTH_CM - distCm) / usable) * 100;
    return Math.max(0, Math.min(100, Math.round(pct)));
  }

  function distToEchoUs(distCm) {
    return Math.round((distCm * 2) / 0.034);
  }

  function formatTime() {
    return new Date().toTimeString().slice(0, 8);
  }

  function appendSerialLine(text, isAlert = false) {
    const row = document.createElement("div");
    row.className = "serial-row" + (isAlert ? " alert" : "");

    const ts = document.createElement("span");
    ts.className = "serial-time";
    ts.textContent = formatTime() + " ->";

    const msg = document.createElement("span");
    msg.textContent = " " + text;

    row.appendChild(ts);
    row.appendChild(msg);
    el.serialBox.appendChild(row);

    while (el.serialBox.children.length > 45) {
      el.serialBox.removeChild(el.serialBox.firstChild);
    }
    el.serialBox.scrollTop = el.serialBox.scrollHeight;
  }

  function addWaste(binKey, dropCm = 4.0) {
    const bin = state[binKey];
    bin.targetDistCm = Math.max(MIN_DIST_CM, Number((bin.targetDistCm - dropCm).toFixed(1)));
    bin.lidTimer = 0.7;
    bin.drops.push({
      rx: 0.25 + Math.random() * 0.5,
      y: 26,
      vy: 140
    });
    syncSliders();
  }

  function setBinDistance(binKey, cm, isEmptyAction = false) {
    state[binKey].targetDistCm = Math.max(MIN_DIST_CM, Math.min(BIN_DEPTH_CM, cm));
    if (isEmptyAction) {
      state.emptyCount += 1;
      el.emptyCountText.textContent = String(state.emptyCount);
    }
    syncSliders();
  }

  function syncSliders() {
    el.bin1Slider.value = String(state.bin1.targetDistCm);
    el.bin1SliderVal.textContent = `${state.bin1.targetDistCm.toFixed(1)} cm`;
    el.bin2Slider.value = String(state.bin2.targetDistCm);
    el.bin2SliderVal.textContent = `${state.bin2.targetDistCm.toFixed(1)} cm`;
  }

  function completeCycleSample() {
    state.cycleCount += 1;
    el.cycleNumText.textContent = String(state.cycleCount);

    const d1 = Number(state.bin1.distCm.toFixed(1));
    const d2 = Number(state.bin2.distCm.toFixed(1));
    const th = state.thresholdCm;
    const f1 = d1 <= th;
    const f2 = d2 <= th;
    const p1 = distToFillPct(d1);
    const p2 = distToFillPct(d2);
    const [n1, n2] = getBinNames();

    if ((f1 && !state.bin1.wasFull) || (f2 && !state.bin2.wasFull)) {
      state.alertCount += 1;
      el.alertCountText.textContent = String(state.alertCount);
      playAlertBeep();
    } else if (f1 || f2) {
      playAlertBeep();
    }
    state.bin1.wasFull = f1;
    state.bin2.wasFull = f2;

    // Update Bin 1 UI
    el.bin1DistText.textContent = `${d1.toFixed(1)} cm`;
    el.bin1PctText.textContent = `${p1}%`;
    el.bin1EchoText.textContent = `${distToEchoUs(d1)} µs`;
    el.bin1Bar.style.width = `${p1}%`;
    el.bin1Bar.classList.toggle("full", f1);
    el.bin1LedPill.textContent = f1 ? `RED LED 1: ON (≤ ${th.toFixed(1)} cm)` : "RED LED 1: OFF";
    el.bin1LedPill.className = "led-pill " + (f1 ? "on" : "off");

    // Update Bin 2 UI
    el.bin2DistText.textContent = `${d2.toFixed(1)} cm`;
    el.bin2PctText.textContent = `${p2}%`;
    el.bin2EchoText.textContent = `${distToEchoUs(d2)} µs`;
    el.bin2Bar.style.width = `${p2}%`;
    el.bin2Bar.classList.toggle("full", f2);
    el.bin2LedPill.textContent = f2 ? `RED LED 2: ON (≤ ${th.toFixed(1)} cm)` : "RED LED 2: OFF";
    el.bin2LedPill.className = "led-pill " + (f2 ? "on" : "off");

    // Arduino Nano Pin States
    el.pinD4State.textContent = f1 ? "HIGH (5V) — ON" : "LOW (0V) — OFF";
    el.pinD4State.style.color = f1 ? "#b91c1c" : "#111827";
    el.pinD9State.textContent = f2 ? "HIGH (5V) — ON" : "LOW (0V) — OFF";
    el.pinD9State.style.color = f2 ? "#b91c1c" : "#111827";

    // Serial Monitor Line (exact format from smart_dual_bin.ino)
    const line = `${n1}: ${d1.toFixed(1)} cm [${f1 ? "FULL - RED LED ON" : "OK"}]  |  ${n2}: ${d2.toFixed(1)} cm [${f2 ? "FULL - RED LED ON" : "OK"}]`;
    appendSerialLine(line, f1 || f2);

    state.logRows.push({
      ts: formatTime(),
      d1: d1.toFixed(1),
      l1: f1 ? "ON" : "OFF",
      d2: d2.toFixed(1),
      l2: f2 ? "ON" : "OFF"
    });
    if (state.logRows.length > 500) state.logRows.shift();

    // Chart History
    state.history.push({ d1, d2 });
    if (state.history.length > 50) state.history.shift();
    drawChart();
  }

  // --- Blueprint Lab-Style Simulation Canvas ---
  function drawBin(ctx, opts) {
    const { x, y, w, h, bin, title, pinsLabel, isFull } = opts;

    const interiorTop = y + 24;
    const interiorBottom = y + h - 6;
    const interiorH = interiorBottom - interiorTop;

    // Map distance (40 cm empty -> 4 cm full) to pixel Y of rubbish surface
    const clampedDist = Math.max(MIN_DIST_CM, Math.min(BIN_DEPTH_CM, bin.distCm));
    const distRatioFromTop = clampedDist / BIN_DEPTH_CM; // 1.0 when empty, 0.1 when 4cm
    const surfaceY = interiorTop + distRatioFromTop * (interiorH - 4);
    const thresholdY = interiorTop + (state.thresholdCm / BIN_DEPTH_CM) * (interiorH - 4);

    // Title above lid clearance
    ctx.fillStyle = "#1e3a5f";
    ctx.font = "700 13px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(title, x + w / 2, 24);

    ctx.fillStyle = "#526071";
    ctx.font = "600 11px Consolas, monospace";
    ctx.fillText(pinsLabel, x + w / 2, 40);

    // Outer Bin Frame
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = isFull ? "#dc2626" : "#334155";
    ctx.lineWidth = isFull ? 2.5 : 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill();
    ctx.stroke();

    // Clip interior
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 5);
    ctx.clip();

    // Depth scale ticks (10, 20, 30 cm)
    ctx.strokeStyle = "#cbd5e1";
    ctx.fillStyle = "#64748b";
    ctx.font = "600 9.5px Consolas, monospace";
    ctx.textAlign = "left";
    [10, 20, 30].forEach((cmTick) => {
      const ty = interiorTop + (cmTick / BIN_DEPTH_CM) * (interiorH - 4);
      ctx.beginPath();
      ctx.moveTo(x + 4, ty);
      ctx.lineTo(x + 13, ty);
      ctx.stroke();
      ctx.fillText(`${cmTick}cm`, x + 16, ty + 3);
    });

    // Rubbish Fill Mass
    ctx.fillStyle = isFull ? "#fecaca" : "#dbeafe";
    ctx.fillRect(x + 2, surfaceY, w - 4, interiorBottom - surfaceY + 4);
    ctx.strokeStyle = isFull ? "#b91c1c" : "#2563eb";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 2, surfaceY);
    ctx.lineTo(x + w - 2, surfaceY);
    ctx.stroke();

    // Simple solid waste blocks inside fill
    ctx.fillStyle = isFull ? "rgba(185, 28, 28, 0.25)" : "rgba(30, 58, 95, 0.18)";
    for (let i = 0; i < 6; i++) {
      const bx = x + 24 + ((i * 37) % (w - 60));
      const by = surfaceY + 12 + ((i * 29) % Math.max(12, interiorBottom - surfaceY - 16));
      if (by + 10 < interiorBottom) {
        ctx.fillRect(bx, by, 18, 10);
      }
    }

    // Falling waste drops
    ctx.fillStyle = "#475569";
    for (const d of bin.drops) {
      ctx.fillRect(x + d.rx * (w - 20), y + d.y, 12, 9);
    }

    // 10 cm Red LED Threshold Line
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 4, thresholdY);
    ctx.lineTo(x + w - 4, thresholdY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#b91c1c";
    ctx.font = "700 10px Consolas, monospace";
    ctx.textAlign = "right";
    ctx.fillText(`${state.thresholdCm.toFixed(1)} cm (LED ON)`, x + w - 8, thresholdY - 4);

    // Ultrasonic Wave & Measurement Line
    const cx = x + w / 2;
    const sensorY = y + 23;

    ctx.strokeStyle = "#64748b";
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cx, sensorY);
    ctx.lineTo(cx, surfaceY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Continuous ultrasonic TX (down) and RX echo (up) pulse animation
    const waveCycle = state.wavePhase % 1;
    const isTx = waveCycle < 0.5;
    const frac = isTx ? waveCycle * 2 : (waveCycle - 0.5) * 2;
    const span = Math.max(16, surfaceY - sensorY);
    const wy = isTx ? sensorY + frac * span : surfaceY - frac * span;
    const spread = 14 + frac * 18;

    ctx.strokeStyle = isTx ? "#2563eb" : "#d97706";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    if (isTx) {
      ctx.arc(cx, wy - spread * 0.4, spread, 0.25 * Math.PI, 0.75 * Math.PI);
    } else {
      ctx.arc(cx, wy + spread * 0.4, spread, 1.25 * Math.PI, 1.75 * Math.PI);
    }
    ctx.stroke();

    // Distance Callout Label (avoid overlapping 10 cm threshold text)
    let midY = Math.max(sensorY + 18, (sensorY + surfaceY) / 2);
    if (Math.abs(midY - thresholdY) < 16 && surfaceY > thresholdY + 26) {
      midY = thresholdY + 18;
    }
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx - 40, midY - 10, 80, 20, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isFull ? "#b91c1c" : "#0f172a";
    ctx.font = "700 11px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(`${bin.distCm.toFixed(1)} cm`, cx, midY + 4);

    // HC-SR04 Module mounted under bin top
    ctx.fillStyle = "#1e3a5f";
    ctx.fillRect(cx - 38, y + 4, 76, 17);
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.arc(cx - 18, y + 12, 5, 0, Math.PI * 2);
    ctx.arc(cx + 18, y + 12, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 8px Consolas, monospace";
    ctx.fillText("HC-SR04", cx, y + 15);

    ctx.restore();

    // Hinged Lid
    ctx.save();
    ctx.translate(x - 3, y);
    ctx.rotate(-bin.lidAngle);
    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.roundRect(0, -11, w + 6, 11, 4);
    ctx.fill();
    ctx.restore();

    // Bottom Status Label
    const tLabel = state.thresholdCm.toFixed(1);
    ctx.fillStyle = isFull ? "#b91c1c" : "#334155";
    ctx.font = "700 12px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      isFull ? `STATUS: FULL (${bin.distCm.toFixed(1)} cm ≤ ${tLabel} cm)` : `STATUS: OK (${bin.distCm.toFixed(1)} cm > ${tLabel} cm)`,
      x + w / 2,
      y + h + 22
    );
  }

  function drawCenterArduinoNano(ctx, cx, cy, bin1Full, bin2Full) {
    // Connecting wires to Bin 1 & Bin 2 sensors
    ctx.strokeStyle = "#2563eb";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - 64, cy - 34);
    ctx.lineTo(cx - 102, cy - 34);
    ctx.lineTo(cx - 102, 126);
    ctx.lineTo(cx - 134, 126);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx + 64, cy - 34);
    ctx.lineTo(cx + 102, cy - 34);
    ctx.lineTo(cx + 102, 126);
    ctx.lineTo(cx + 134, 126);
    ctx.stroke();

    // Breadboard + Arduino Nano Module
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - 72, cy - 82, 144, 188, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#1e3a5f";
    ctx.beginPath();
    ctx.roundRect(cx - 56, cy - 68, 112, 92, 6);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("ARDUINO NANO", cx, cy - 48);

    ctx.fillStyle = "#bfdbfe";
    ctx.font = "600 9.5px Consolas, monospace";
    ctx.fillText("9600 BAUD", cx, cy - 32);
    ctx.fillText(`D2/D3  |  D7/D8`, cx, cy - 14);
    ctx.fillText(`Limit: ${state.thresholdCm.toFixed(1)} cm`, cx, cy + 4);

    // Physical Red LED 1 & Red LED 2 on Breadboard
    function drawLed(lx, ly, label, isOn) {
      ctx.fillStyle = isOn ? "#ef4444" : "#e2e8f0";
      ctx.strokeStyle = isOn ? "#991b1b" : "#94a3b8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(lx, ly, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isOn ? "#991b1b" : "#475569";
      ctx.font = "700 9.5px Consolas, monospace";
      ctx.fillText(label, lx, ly + 23);
      ctx.fillText(isOn ? "ON" : "OFF", lx, ly + 35);
    }

    drawLed(cx - 32, cy + 54, "LED 1 (D4)", bin1Full);
    drawLed(cx + 32, cy + 54, "LED 2 (D9)", bin2Full);
  }

  function renderSimCanvas() {
    const w = el.simCanvas.width;
    const h = el.simCanvas.height;
    simCtx.clearRect(0, 0, w, h);

    // Clean engineering graph-paper background
    simCtx.fillStyle = "#fafbfd";
    simCtx.fillRect(0, 0, w, h);
    simCtx.strokeStyle = "#eef2f6";
    simCtx.lineWidth = 1;
    for (let x = 0; x < w; x += 24) {
      simCtx.beginPath(); simCtx.moveTo(x, 0); simCtx.lineTo(x, h); simCtx.stroke();
    }
    for (let y = 0; y < h; y += 24) {
      simCtx.beginPath(); simCtx.moveTo(0, y); simCtx.lineTo(w, y); simCtx.stroke();
    }

    const bin1Full = state.bin1.distCm <= state.thresholdCm;
    const bin2Full = state.bin2.distCm <= state.thresholdCm;
    const [n1, n2] = getBinNames();

    drawBin(simCtx, {
      x: 56,
      y: 112,
      w: 245,
      h: 256,
      bin: state.bin1,
      title: `${n1.toUpperCase()} (HC-SR04 #1)`,
      pinsLabel: "TRIG: D2  •  ECHO: D3  •  LED: D4",
      isFull: bin1Full
    });

    drawBin(simCtx, {
      x: 579,
      y: 112,
      w: 245,
      h: 256,
      bin: state.bin2,
      title: `${n2.toUpperCase()} (HC-SR04 #2)`,
      pinsLabel: "TRIG: D7  •  ECHO: D8  •  LED: D9",
      isFull: bin2Full
    });

    drawCenterArduinoNano(simCtx, w / 2, 232, bin1Full, bin2Full);
  }

  // --- Distance Over Time Chart ---
  function drawChart() {
    const w = el.chartCanvas.width;
    const h = el.chartCanvas.height;
    const padL = 42, padR = 12, padT = 14, padB = 22;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    chartCtx.clearRect(0, 0, w, h);
    chartCtx.fillStyle = "#fafbfd";
    chartCtx.fillRect(0, 0, w, h);

    const ticks = [0, 10, 20, 30, 40];
    chartCtx.font = "600 10px Consolas, monospace";
    chartCtx.textAlign = "right";

    for (const cm of ticks) {
      const gy = padT + plotH - (cm / BIN_DEPTH_CM) * plotH;
      chartCtx.strokeStyle = "#e2e8f0";
      chartCtx.beginPath();
      chartCtx.moveTo(padL, gy);
      chartCtx.lineTo(w - padR, gy);
      chartCtx.stroke();

      chartCtx.fillStyle = "#64748b";
      chartCtx.fillText(`${cm}cm`, padL - 5, gy + 3);
    }

    // Dynamic Threshold Line
    const thY = padT + plotH - (state.thresholdCm / BIN_DEPTH_CM) * plotH;
    chartCtx.strokeStyle = "#ef4444";
    chartCtx.setLineDash([5, 4]);
    chartCtx.beginPath();
    chartCtx.moveTo(padL, thY);
    chartCtx.lineTo(w - padR, thY);
    chartCtx.stroke();
    chartCtx.setLineDash([]);

    if (state.history.length < 2) return;

    function drawLine(key, color) {
      chartCtx.beginPath();
      state.history.forEach((pt, idx) => {
        const px = padL + (idx / Math.max(1, state.history.length - 1)) * plotW;
        const py = padT + plotH - (pt[key] / BIN_DEPTH_CM) * plotH;
        if (idx === 0) chartCtx.moveTo(px, py);
        else chartCtx.lineTo(px, py);
      });
      chartCtx.strokeStyle = color;
      chartCtx.lineWidth = 2.2;
      chartCtx.stroke();
    }

    drawLine("d1", "#1e3a5f");
    drawLine("d2", "#0284c7");
  }

  // --- Loop & Physics ---
  function updateSimulation(dt) {
    ["bin1", "bin2"].forEach((key) => {
      const bin = state[key];
      bin.distCm += (bin.targetDistCm - bin.distCm) * Math.min(1, dt * 8 * state.speed);

      if (bin.lidTimer > 0) {
        bin.lidTimer = Math.max(0, bin.lidTimer - dt * state.speed);
        bin.lidAngle += (0.24 - bin.lidAngle) * Math.min(1, dt * 12);
      } else {
        bin.lidAngle += (0 - bin.lidAngle) * Math.min(1, dt * 10);
      }

      for (let i = bin.drops.length - 1; i >= 0; i--) {
        const d = bin.drops[i];
        d.vy += 380 * dt * state.speed;
        d.y += d.vy * dt * state.speed;
        if (d.y > 220) bin.drops.splice(i, 1);
      }
    });

    if (state.autoFill && !state.webSerialConnected) {
      state.autoDropTimerSec += dt * state.speed;
      if (state.autoDropTimerSec >= 2.2) {
        state.autoDropTimerSec = 0;
        const target = Math.random() < 0.5 ? "bin1" : "bin2";
        if (state[target].targetDistCm > 6.5) {
          addWaste(target, 2.5 + Math.random() * 2.5);
        } else {
          // Reset bin after sitting full briefly in auto demo
          if (Math.random() < 0.4) {
            setBinDistance(target, 38.0, true);
          }
        }
      }
    }

    if (!state.webSerialConnected) {
      state.wavePhase += (dt * 1000 * state.speed) / BASE_CYCLE_MS;
      state.cycleTimerMs += dt * 1000 * state.speed;
      if (state.cycleTimerMs >= BASE_CYCLE_MS) {
        state.cycleTimerMs = 0;
        completeCycleSample();
      }
    }
  }

  function animate(now) {
    const dt = Math.min(0.05, (now - state.lastTime) / 1000);
    state.lastTime = now;
    if (!state.paused) {
      updateSimulation(dt);
    }
    renderSimCanvas();
    requestAnimationFrame(animate);
  }

  // --- Web Serial API (Physical Arduino Nano) ---
  async function connectArduinoSerial() {
    if (!("serial" in navigator)) {
      appendSerialLine("Web Serial requires Chrome or Edge on localhost/HTTPS.", true);
      return;
    }
    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: 9600 });
      state.webSerialConnected = true;
      el.simStateTag.textContent = "● Arduino Nano Connected (USB)";
      appendSerialLine("Connected to Arduino Nano at 9600 baud.");

      const decoder = new TextDecoderStream();
      port.readable.pipeTo(decoder.writable);
      const reader = decoder.readable.getReader();
      let buf = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const raw of lines) {
          const line = raw.trim();
          if (!line) continue;
          const m = line.match(/Bin 1:\s*([\d.]+)\s*cm.*Bin 2:\s*([\d.]+)\s*cm/i);
          if (m) {
            state.bin1.distCm = state.bin1.targetDistCm = parseFloat(m[1]);
            state.bin2.distCm = state.bin2.targetDistCm = parseFloat(m[2]);
            syncSliders();
            completeCycleSample();
          } else {
            appendSerialLine(line);
          }
        }
      }
    } catch (err) {
      appendSerialLine(`USB Serial skipped: ${err.message}`);
    }
  }

  // --- Tabs & Controls ---
  function initTabs() {
    const tabs = document.querySelectorAll(".nav-tab");
    const views = document.querySelectorAll(".tab-view");
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const target = tab.dataset.tab;
        tabs.forEach((t) => {
          const active = t === tab;
          t.classList.toggle("active", active);
          t.setAttribute("aria-selected", String(active));
        });
        views.forEach((v) => v.classList.toggle("active", v.id === `tab-${target}`));
      });
    });
  }

  function updateMathCalculator() {
    const dur = Number(el.calcEchoInput.value);
    const cm = (dur * 0.034) / 2;
    const isFull = cm <= state.thresholdCm;
    const tStr = state.thresholdCm.toFixed(1);
    el.calcEchoLabel.textContent = `${dur} µs`;
    el.calcDurSpan.textContent = String(dur);
    el.calcCmSpan.textContent = `${cm.toFixed(1)} cm`;
    el.calcDecision.className = "calc-decision" + (isFull ? "" : " ok");
    el.calcDecision.textContent = isFull
      ? `Result: ${cm.toFixed(1)} cm ≤ ${tStr} cm → RED LED ON (Bin Nearly Full)`
      : `Result: ${cm.toFixed(1)} cm > ${tStr} cm → RED LED OFF (Bin OK)`;
  }

  function exportSerialCsv() {
    const header = "Time,Bin1_cm,Bin1_LED,Bin2_cm,Bin2_LED\n";
    const rows = state.logRows.map((r) => `${r.ts},${r.d1},${r.l1},${r.d2},${r.l2}`).join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "dual_bin_serial_log.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function initEvents() {
    el.btnAddBin1.addEventListener("click", () => addWaste("bin1", 4.5));
    el.btnAddBin2.addEventListener("click", () => addWaste("bin2", 4.5));
    el.btnEmpty1.addEventListener("click", () => setBinDistance("bin1", 40.0, true));
    el.btnEmpty2.addEventListener("click", () => setBinDistance("bin2", 40.0, true));
    el.btnTestFull1.addEventListener("click", () => setBinDistance("bin1", 8.0));
    el.btnTestFull2.addEventListener("click", () => setBinDistance("bin2", 7.5));
    el.btnEmptyBoth.addEventListener("click", () => {
      setBinDistance("bin1", 40.0, true);
      setBinDistance("bin2", 40.0, true);
    });

    el.bin1Slider.addEventListener("input", (e) => {
      setBinDistance("bin1", Number(e.target.value));
    });
    el.bin2Slider.addEventListener("input", (e) => {
      setBinDistance("bin2", Number(e.target.value));
    });
    el.threshSlider.addEventListener("input", (e) => {
      state.thresholdCm = Number(e.target.value);
      updateThresholdLabels();
      updateMathCalculator();
      drawChart();
    });
    el.btnResetThresh.addEventListener("click", () => {
      state.thresholdCm = DEFAULT_THRESHOLD_CM;
      updateThresholdLabels();
      updateMathCalculator();
      drawChart();
    });
    el.speedSlider.addEventListener("input", (e) => {
      state.speed = Number(e.target.value);
      el.speedText.textContent = `${state.speed.toFixed(1)}×`;
    });

    el.btnBinPreset.addEventListener("click", () => {
      state.wetDryMode = !state.wetDryMode;
      updatePresetLabels();
    });

    el.btnSoundToggle.addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      el.btnSoundToggle.setAttribute("aria-pressed", String(state.soundEnabled));
      el.btnSoundToggle.textContent = state.soundEnabled ? "Sound: ON" : "Sound: OFF";
    });

    el.btnAutoFill.addEventListener("click", () => {
      state.autoFill = !state.autoFill;
      el.btnAutoFill.textContent = `Auto-Fill: ${state.autoFill ? "ON" : "OFF"}`;
    });

    el.btnPauseSim.addEventListener("click", () => {
      state.paused = !state.paused;
      el.btnPauseSim.textContent = state.paused ? "Resume" : "Pause";
      el.simStateTag.textContent = state.paused ? "❚❚ Paused" : "● Running (9600 baud)";
      el.simStateTag.classList.toggle("paused", state.paused);
    });

    el.btnExportCsv.addEventListener("click", exportSerialCsv);

    el.btnClearSerial.addEventListener("click", () => {
      el.serialBox.innerHTML = "";
      state.logRows = [];
    });

    el.btnWebSerial.addEventListener("click", connectArduinoSerial);

    el.calcEchoInput.addEventListener("input", updateMathCalculator);

    el.codeViewer.textContent = SKETCH_SOURCE;
    el.btnCopyCode.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(SKETCH_SOURCE);
        el.btnCopyCode.textContent = "Copied!";
        setTimeout(() => { el.btnCopyCode.textContent = "Copy Code"; }, 1400);
      } catch (_) {}
    });
    el.btnDownloadCode.addEventListener("click", () => {
      const blob = new Blob([SKETCH_SOURCE], { type: "text/plain;charset=utf-8" });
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
  initEvents();
  syncSliders();
  updateThresholdLabels();
  updatePresetLabels();
  updateMathCalculator();
  appendSerialLine("Smart Dual-Bin Trash Level Indicator Initialized");
  completeCycleSample();
  requestAnimationFrame(animate);
})();
