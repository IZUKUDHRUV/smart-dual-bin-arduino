# Smart Dual-Bin Trash Level Indicator Using Arduino

A complete hardware + software solution and real-time animated simulation dashboard for monitoring **Wet (Organic)** and **Dry (Recyclable)** waste levels using an **Arduino Uno** and **HC-SR04 Ultrasonic Sensors**.

## Contents
- `arduino/smart_dual_bin.ino` — Production-ready Arduino sketch with 3-sample median filtering, 16×2 I2C LCD output, 6 status LEDs, active buzzer alert, and JSON serial telemetry (`9600` baud).
- `index.html`, `styles.css`, `app.js` — Interactive simulation & monitoring dashboard featuring:
  - Animated dual-bin cutaway view with falling waste items, auto-opening servo lids, and live **HC-SR04 ultrasonic transmit/echo wave pulses**.
  - Live **Arduino Uno pin visualizer** and **16×2 I2C LCD screen mirror**.
  - Real-time **KPI cards**, **time-series fill level chart**, and **Serial Monitor** (with optional **Web Serial API** support for a physical Arduino).
  - Full **Circuit Pinout**, **Bill of Materials (BOM)**, **Arduino Code Viewer/Downloader**, and **Project Summary**.

## Pin Mapping (Arduino Uno)
| Component | Pin | Function |
|---|---|---|
| Wet Bin HC-SR04 TRIG / ECHO | `D2` / `D3` | Ultrasonic pulse & echo |
| Wet Bin LEDs (Green / Yellow / Red) | `D4` / `D5` / `D6` | Fill status indicators |
| Dry Bin HC-SR04 TRIG / ECHO | `D7` / `D8` | Ultrasonic pulse & echo |
| Dry Bin LEDs (Green / Yellow / Red) | `D9` / `D10` / `D11` | Fill status indicators |
| Piezo Buzzer | `D12` | Audio alert when either bin >= 85% |
| 16×2 I2C LCD (SDA / SCL) | `A4` / `A5` | Local display (`0x27`) |

## Quick Start
Open `index.html` directly in any modern browser or serve the folder locally:
```powershell
python -m http.server 8080
```
Then visit `http://localhost:8080`.
