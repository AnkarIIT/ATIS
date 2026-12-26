import { chromium } from 'playwright-core';

const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));

await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('text=Generate Output', { timeout: 60000 });

// sender script (or a real sim bridge) posts current conditions first
await page.evaluate(async () => {
  await fetch('/api/sim/weather', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ icao: 'VIDP', windDir: 270, windSpeedKt: 9, windGustKt: 16, visKm: 6, tempC: 31, dewPt: 24, qnhHpa: 1008 }),
  });
});

await page.fill('#metarIcaoInput', 'VIDP');
await page.getByRole('button', { name: /Fetch simulator WX/ }).click();
await page.waitForTimeout(1200);
const vals = {
  dir: await page.inputValue('#windDirNum'),
  spd: await page.inputValue('#windSpdNum'),
  gust: await page.inputValue('#windGustNum'),
  vis: await page.inputValue('#visKmNum'),
  temp: await page.inputValue('#tempC'),
  qnh: await page.inputValue('#qnhHpa'),
};
console.log('form after sim fetch:', JSON.stringify(vals));
console.log(vals.dir === '270' && vals.spd === '9' && vals.gust === '16' && vals.vis === '6' && vals.temp === '31' && vals.qnh === '1008' ? 'SIM WX PASS' : 'SIM WX FAIL');
await browser.close();
