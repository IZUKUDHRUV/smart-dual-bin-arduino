# Smart Dual-Bin Trash Level Indicator Using Arduino

**EVS Project | Dept. of Computer Science and Engineering, BMSIT&M (2026–27)**  
Team: Ankit Anand Kangalekar (`1BY24CS022`), Viveka (`1TD24CS344`), Dhruv Jain (`1BY24CS077`), Chethan L (`1TD24CS057`)

## Overview
A simple, standalone, low-cost prototype (~₹750–₹1,100) that monitors the fill level of two separate bins independently using an **Arduino Nano**, **two HC-SR04 ultrasonic sensors**, and **two Red LEDs** on a breadboard—without GSM, Wi-Fi, or mobile apps.

When rubbish inside either bin comes within **10 cm** of its ultrasonic sensor, the Arduino Nano switches **ON** that bin's Red LED and prints both bin distances to the **Serial Monitor (9600 baud)**.

## Pin Mapping (Arduino Nano)
| Component | Pin | Purpose |
|---|---|---|
| Ultrasonic Sensor 1 (Bin 1) TRIG / ECHO | `D2` / `D3` | Measure distance to Bin 1 rubbish |
| Red LED 1 (+ 220 Ω resistor) | `D4` | Turns ON when `Bin 1 <= 10 cm` |
| Ultrasonic Sensor 2 (Bin 2) TRIG / ECHO | `D7` / `D8` | Measure distance to Bin 2 rubbish |
| Red LED 2 (+ 220 Ω resistor) | `D9` | Turns ON when `Bin 2 <= 10 cm` |

## Run Locally
```powershell
node server.js
```
Open `http://127.0.0.1:8080`.
