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

await page.getByRole('button', { name: /Generate WAV/ }).first().click();
await page.waitForSelector('button:has-text("Download WAV")', { timeout: 420000 });
console.log('WAV generated: PASS');

const dlPromise = page.waitForEvent('download', { timeout: 120000 });
const t = Date.now();
await page.getByRole('button', { name: /^MP3$/ }).click();
const dl = await dlPromise;
const path = '/tmp/opencode/out-test.mp3';
await dl.saveAs(path);
const buf = fs.readFileSync(path);
const name = await dl.suggestedFilename();
const hasId3 = buf.subarray(0, 3).toString() === 'ID3';
const hasSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
console.log(`mp3: ${name} bytes=${buf.length} encode=${((Date.now() - t) / 1000).toFixed(1)}s header=${hasId3 ? 'ID3' : hasSync ? 'frame-sync' : 'UNKNOWN'}`);
console.log(buf.length > 50000 && buf.length < 2000000 && (hasId3 || hasSync) && name.endsWith('.mp3') ? 'MP3 OK' : 'MP3 ISSUE');
await browser.close();
