# Shamba Smart — React (IoT Precision Agriculture Web App)

A smart farming web application for **Shamba Smart** (Farmers Hope), rewritten from Flutter into React with Vite, TypeScript, and Tailwind CSS. The app interfaces with the Farmer-Hub ESP32 edge node for telemetry, irrigation pump control, weather forecasts, crop market prices, and Gemini-powered AI agronomy advice.

## Features

- **Home Screen**:
  - Offline/online connectivity indicator with auto-reconnect
  - Expandable weather card with current temperature, humidity, wind speed, and multi-day forecast
  - Quick action grid (Monitor, Market, AI Advisor, Category, Biography, Diagnose)
  - ESP32 Smart Farm Manager card with physical water pump actuator toggle and connection status
  - Agricultural news feed ("Habari za Kilimo") with category-coded topics
- **Monitor / Dashboard**:
  - Live sensor gauges: Soil Moisture (%), Soil pH, Electrical Conductivity (EC mS/cm), Soil Temperature (°C), Air Humidity (%)
  - Threshold alert styling for low soil moisture (< 25%) and abnormal pH (< 5.5 or > 7.5)
  - Web Bluetooth (BLE) scanner with automatic fallback to Cloud MQTT / Simulated Telemetry
  - Direct irrigation pump remote control switch
  - Recent telemetry trends history table
- **Market**:
  - Agricultural crop market price listings across Tanzanian regions (Dodoma, Singida, Iringa, Morogoro, etc.)
  - Price trend indicators (inapanda / inashuka)
  - Search and filter by crop or region
  - Form to submit new market price entries
- **AI Advisor (Gemini Agronomist)**:
  - Grounded conversational agronomist with real-time soil telemetry context (moisture, pH, EC, temperature)
  - Bring-Your-Own-Key (BYOK) modal storing Gemini API key locally in the browser
  - Multi-modal photo upload for crop and leaf disease diagnosis
  - Quick recommendation chips (Chunguza Udongo, Ushauri wa Umwagiliaji, Tambua Ugonjwa wa Zao)
- **Category**:
  - Interactive crop and agricultural guides: Mahindi, Mpunga, Mboga, Mifugo, Umwagiliaji, Soko
  - Target pH, soil moisture ranges, fertilizer regimes, and pest management
- **Biography**:
  - Farmer profile with editable farm acreage, primary crops, and region
  - IoT hardware status and local storage metrics

## Architecture

- **Framework**: React 18 with Vite and TypeScript
- **Styling**: Tailwind CSS v4 using the Smart Farm ag-tech dark palette:
  - Obsidian (`#0B130E`), Forest Surface (`#16251D`), Primary Green (`#0F4A1E`), Mint Green (`#2ECC71`), Solar Yellow (`#F1C40F`)
- **Persistence**: Local browser storage with offline mutation caching and cloud synchronization
- **Hardware Integration**: Dual-mode BLE (Web Bluetooth API) and Cloud MQTT with live telemetry simulator

## Development

```bash
npm install
npm run dev
```

Build for production:
```bash
npm run build
```
