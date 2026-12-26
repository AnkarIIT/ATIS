# ATIS

**ATIS** is a responsive web workstation for building ICAO-compliant D-ATIS uplink messages, Global Reporting Format (GRF / RCR) runway condition reports, formatted A4 PDF briefing summaries, and browser-synthesised **Kokoro-82M** radiotelephony (RTF) audio broadcasts.

> Built for aviation training, briefing, simulation, and classroom use. Always verify operational broadcasts against official ATS / eAIP publications.

---

## Features

### 1. Console (Builder)
- **36 built-in Indian aerodromes** sorted alphabetically (A–Z), each with verified runway lists — selecting an airport strictly locks **Runway in use** to that airport's runways.
- **Custom aerodromes** with full add, edit, delete, search, and JSON import/export backup saved in `localStorage`.
- **Arrival (`ARR`) & Departure (`DEP`) modes**, NATO info letter selector with `+1 Letter` auto-cycle & UTC timestamp sync, and approach type selector (`ILS`, `RNP`, `VOR`, `GLS`, `VISUAL`, `NONE`).
- **Live METAR auto-fill** via `GET /api/metar` (proxying `aviationweather.gov`) plus direct **raw METAR / SPECI paste** parsing (`CAVOK`, `VRB`, gusts, `RVR`, `Q`/`A` altimeter, negative temperatures, `NOSIG`/`BECMG`/`TEMPO`).
- **GRF / RCR Runway Condition Report** across all three runway thirds (`TDZ`, `MID`, `STOP END`) with RWYCC `0–6` keyboard shortcuts, coverage, contaminant, depth, one-click copy from 1st third, and live color-coded runway strip visualization.
- **Surface Wind & Visibility** with interactive **Wind vs. Runway Compass** (headwind/tailwind and crosswind components, `360°` North normalization, gust readout, `VRB` wind ring), prevailing visibility (`9999` for ≥10 km), and optional RVR.
- **Scenario presets** (`VOHS Monsoon`, `VIDP Fog / LVP`, `VABB CAVOK`) and live validation advisory banner.
- **Sticky bottom preview bar** with live D-ATIS uplink line and a one-click **Generate Output →** button.

### 2. Output & Broadcast
- **Side-by-side unclipped editors** for the **D-ATIS Uplink Message** and **ICAO Spoken RTF Voice Script**, with manual override tracking, stale-sync warning banner, one-click **Sync**, and **Copy**.
- **In-browser Kokoro-82M TTS** running in a Web Worker (`kokoro-js`, ONNX WASM) with US & UK English male/female voices, live speed control (`0.7x–1.4x`), **Test TX** voice check, pause/resume/stop, scrub bar, optional **Repeat TX** loop, and real cancellation support.
- **Download PDF**: exports an ink-friendly A4 printable summary (`jsPDF`) containing metadata, optional raw METAR, color-coded GRF/RCR table, wind/MET summary grid, D-ATIS text, and RTF voice script.
- **Single Audio (WAV)**: generates and downloads a 24 kHz mono `.wav` recording (`_EDITED` suffix when manually overridden).
- **Batch Export (ARR + DEP)**:
  - **ZIP Pack** (`jszip`): bundles both `ARR` and `DEP` `.wav` files, D-ATIS `.txt` files, spoken RTF scripts, and a readme manifest.
  - **Combined WAV**: losslessly concatenates `ARR` + 2-second silence gap + `DEP` into a single PCM `.wav` file.

### 3. History Log
- Dedicated **History** tab storing up to 30 recent **`.wav` audio recordings** and **`.pdf` briefing reports** locally (`localStorage` metadata + **IndexedDB** binary blobs).
- Filter by **file type** (`All files` / `WAV` / `PDF`), **operation mode** (`ALL` / `ARR` / `DEP`), or search by ICAO, airport name, info letter, runway, or filename.
- **Replay / Stop** saved audio directly from IndexedDB.
- **Download** saved `.wav` or `.pdf` files at any time.
- **Compare** any saved entry against the current Output with inline token-level diff highlighting.
- **Load** a saved D-ATIS and RTF script straight back into the Output editor.

### 4. Aerodromes & RTF Ref
- **Aerodromes directory**: searchable A–Z table of built-in and custom stations with one-click load into Console and JSON import/export.
- **RTF Reference**: searchable NATO phonetic alphabet, ICAO numerals, MET abbreviations, and RWYCC braking action codes with click-to-pronounce via browser `speechSynthesis`.

### 5. Offline-Friendly Behavior
- The app remains usable without internet connectivity (shows a non-blocking banner instead of locking the UI).
- D-ATIS drafting, PDF export, Aerodromes, RTF Ref, History replay/downloads, and already-cached TTS audio continue to work offline. Only live METAR lookups and first-time/uncached Kokoro-82M model synthesis require internet.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons
- **Audio Synthesis:** `kokoro-js` (Kokoro-82M ONNX in a Web Worker) + custom PCM WAV combiner
- **Exports:** `jspdf` (A4 PDF briefing summaries) & `jszip` (ARR + DEP batch archives)
- **Local Persistence:** `localStorage` (draft form, voice preferences, custom airports, history metadata) + `IndexedDB` (WAV & PDF blobs)
- **Backend Proxy:** Express (`server.ts`) serving Vite middleware in dev (or `dist/` in prod) with `GET /api/health` and cached/rate-limited `GET /api/metar`

---

## Getting Started

### Prerequisites
- Node.js 20+ (or Bun)

### Installation

```bash
npm install
```

### Development

Starts the Express server with Vite middleware on `http://localhost:3000`:

```bash
npm run dev
```

### Type-check & Production Build

```bash
npm run lint     # Runs tsc --noEmit
npm run build    # Builds client (dist/) and server (dist-server/server.js)
npm start        # Runs node dist-server/server.js
```

### Clean Build Artifacts

```bash
npm run clean
```

---

## API Endpoints

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Simple health check returning `{ "ok": true }`. |
| `GET` | `/api/metar?icao=VOHS` | Validates 4-character ICAO code, proxies `aviationweather.gov`, caches responses for 60s, enforces 8s timeout and 30 req/min/IP rate limiting. |

---

## Project Structure

```text
├── index.html                  # HTML entry point & fonts (Manrope, IBM Plex Mono)
├── server.ts                   # Express server + /api/health & /api/metar proxy
├── vite.config.ts              # Vite + Tailwind v4 configuration
├── package.json                # Scripts & dependencies
└── src/
    ├── App.tsx                 # Main app shell, navigation, form state & history wiring
    ├── index.css               # Tailwind v4 styles, theme tokens & animations
    ├── types/
    │   └── atis.ts             # Shared TypeScript interfaces & types
    ├── data/
    │   └── aviationData.ts     # 36 Indian airports, RCR codes, NATO phonetics, voices, presets
    ├── hooks/
    │   └── useBroadcastAudio.ts# Kokoro-82M playback, caching, batch export & history hooks
    ├── workers/
    │   └── kokoroWorker.ts     # Web Worker running Kokoro-82M ONNX synthesis
    ├── components/
    │   ├── AddAirportModal.tsx # Add/edit custom aerodrome modal with validation
    │   ├── AirportsView.tsx    # Searchable A–Z aerodrome directory + JSON backup
    │   ├── BroadcastConsole.tsx# Output page (PDF/WAV/Batch exports, editors & TTS console)
    │   ├── FlightTakeoffLoader.tsx # Inline synthesis progress animation
    │   ├── HistoryLogPanel.tsx # Dedicated History tab (WAV + PDF log, replay & diff)
    │   ├── PhoneticsView.tsx   # Searchable ICAO RTF reference with click-to-pronounce
    │   ├── RunwayConditionStrip.tsx # Visual 3-zone GRF runway surface strip
    │   ├── ToastStack.tsx      # Non-blocking toast notifications
    │   └── WindRunwayCompass.tsx # SVG wind vector & runway component compass
    └── utils/
        ├── atisFormatter.ts    # D-ATIS text, ICAO spoken script & validation rules
        ├── audioBatch.ts       # Lossless PCM WAV combiner & JSZip batch packager
        ├── historyStore.ts     # localStorage metadata + IndexedDB WAV/PDF blob store
        ├── kokoroTts.ts        # Main-thread client & cancellation bridge for Kokoro worker
        ├── metarParser.ts      # Live JSON & raw METAR/SPECI string parser
        └── pdfExport.ts        # A4 jsPDF summary generator (returns filename + Blob)
```

---

## Notes on Browser Storage

| Store | Key / DB Name | Purpose |
| --- | --- | --- |
| `localStorage` | `atis_studio_draft_form_v1` | Current form draft |
| `localStorage` | `atis_studio_custom_airports_v1` | User-added custom aerodromes |
| `localStorage` | `atis_studio_voice_prefs_v3` | Selected voice, accent & TX speed |
| `localStorage` | `atis_history_meta_v1` | History metadata (up to 30 entries) |
| `IndexedDB` | `atis_history_db_v1` (`audio_blobs`) | Persisted `.wav` and `.pdf` file blobs |

Clearing browser site data will remove custom airports, saved preferences, and local history recordings.

---

## Local install (npm package)

Requirements: Node.js >= 18 aur internet (sirf pehli baar `npm install` ke liye;
live METAR ke liye runtime par bhi internet chahiye).

```bash
# 1) Package tarball banao (build khud ho jayega — prepack script)
npm install        # dev dependencies, ek baar
npm run pack:local # atis-1.0.0.tgz banega

# 2) Globally install karo
npm install -g ./atis-1.0.0.tgz

# 3) Chalao — browser auto-open hoga http://localhost:3000 par
atis               # Ctrl+C se band
atis --port 3100   # custom port
atis --no-open     # browser mat kholo
npm uninstall -g atis
```

Seedha folder se bhi install ho sakta hai (pehle `npm run build` chala lo):

```bash
npm install -g .
atis
```

## App ki tarah install karo (Desktop / Mobile / Tablet)

Ye ek **PWA (installable web app)** hai — ek hi codebase sab devices par chalta hai:

- **Desktop (Chrome/Edge):** address bar mein *Install* icon → app alag window mein khulega, Start menu / taskbar par pin hoga.
- **Android (Chrome):** menu → *Install app* / *Add to Home screen*.
- **iPhone/iPad (Safari):** Share → *Add to Home Screen*.

Install ke baad app offline bhi khulega (app shell cache hai; live METAR aur pehli baar TTS model download ke liye net chahiye). Browser ke hisaab se install prompt may differ.

> **Zaroori:** PWA install sirf **secure context** mein hota hai — `http://localhost`
> (is machine par) ya koi bhi **HTTPS** URL. Dusri device (phone/tablet) se same
> Wi-Fi par `http://<pc-ip>:3000` khul jayegi aur app use ho jayega, lekin
> install option ke liye site ko HTTPS par host karna padega.

> Offline TTS ke liye pehle ek baar `npm run setup:model` chala lo — Kokoro model (~90MB) `public/models/` me aa jayega, uske baad voice generation bina internet ke chalegi.
