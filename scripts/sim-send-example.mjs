#!/usr/bin/env node
// Example simulator-weather sender.
// A real bridge (MSFS SimConnect / X-Plane plugin / any script that can read
// current conditions) POSTs the same JSON shape to the ATIS server; the
// builder then picks it up with "Fetch simulator WX".
//
// Usage: node scripts/sim-send-example.mjs [ICAO]
const icao = (process.argv[2] ?? 'VIDP').toUpperCase();

const res = await fetch('http://localhost:3000/api/sim/weather', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    icao,
    windDir: 270,
    windSpeedKt: 9,
    windGustKt: 16,
    visKm: 6,
    tempC: 31,
    dewPt: 24,
    qnhHpa: 1008,
  }),
});
console.log(`POST /api/sim/weather ${icao} -> HTTP ${res.status}`);
console.log(await res.text());
