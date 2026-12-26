import { chromium } from 'playwright-core';
import fs from 'node:fs';

const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));

await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('text=Generate Output', { timeout: 60000 });
await page.getByRole('button', { name: /Generate Output/ }).click();
await page.waitForSelector('textarea#spokenOutput', { timeout: 15000 });

// 1. Model button visible on fresh profile, click installs offline model
const btn = page.getByRole('button', { name: /Download voice model for offline/ });
console.log('model button visible:', (await btn.count()) > 0 ? 'PASS' : 'FAIL');
await btn.click();
await page.waitForSelector('text=Voice model cached on this device', { timeout: 180000 });
console.log('model installed via button: PASS');

// 2. Set TX speed 1.3x via the real slider (React controlled input)
await page.evaluate(() => {
  const r = document.querySelector('#rateRange');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(r, '1.3');
  r.dispatchEvent(new Event('input', { bubbles: true }));
  r.dispatchEvent(new Event('change', { bubbles: true }));
});
await page.waitForTimeout(400);
const rateLabel = await page.evaluate(() => document.body.innerText.match(/1\.30x/)?.[0]);
console.log('slider at 1.30x:', rateLabel ? 'PASS' : 'FAIL');

// 3. Space shortcut starts playback (streaming)
const t = Date.now();
await page.evaluate(() => document.body.focus());
await page.keyboard.press(' ');
await page.waitForFunction(
  () => document.body.innerText.includes('ON AIR'),
  null,
  { timeout: 120000 }
);
console.log(`space shortcut -> first audio in ${((Date.now() - t) / 1000).toFixed(1)}s: PASS`);

// 4. Wait complete, download WAV, verify duration reflects baked 1.3x speed
await page.waitForSelector('button:has-text("Download WAV")', { timeout: 420000 });
const dlPromise = page.waitForEvent('download', { timeout: 30000 });
await page.getByRole('button', { name: /Download WAV/ }).click();
const dl = await dlPromise;
const path = '/tmp/opencode/baked-13x.wav';
await dl.saveAs(path);
const secs = (fs.statSync(path).size - 44) / 48000;
console.log(`baked 1.3x WAV duration: ${secs.toFixed(1)}s (expect ~43s vs ~56s at 1.0x):`, secs < 50 && secs > 30 ? 'PASS' : 'FAIL');
await browser.close();
