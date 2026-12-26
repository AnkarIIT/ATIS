import { chromium } from 'playwright-core';

const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));

await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('text=Generate Output', { timeout: 60000 });
await page.getByRole('button', { name: /Generate Output/ }).click();
await page.waitForSelector('textarea#spokenOutput', { timeout: 15000 });

// 1. Play with streaming: measure time to first audible segment
let t = Date.now();
await page.getByRole('button', { name: /^Play$/ }).click();
let firstAudioSecs = null;
while (Date.now() - t < 300000) {
  const state = await page.evaluate(() => {
    const seek = document.querySelector('input[aria-label="Audio playback position"]');
    const onAir = document.body.innerText.includes('ON AIR');
    return { seekVal: seek ? Number(seek.value) : null, onAir };
  });
  if (state.onAir || (state.seekVal !== null && state.seekVal > 0)) { firstAudioSecs = ((Date.now() - t) / 1000).toFixed(1); break; }
  await page.waitForTimeout(1500);
}
console.log(`first-audio seconds: ${firstAudioSecs}`);

// 2. Wait for completion (Download WAV)
await page.waitForSelector('button:has-text("Download WAV")', { timeout: 420000 });
console.log(`total seconds: ${((Date.now() - t) / 1000).toFixed(0)}`);

// 3. Cancel mid-stream with edited text (fresh cache key)
const spoken = await page.inputValue('#spokenOutput');
await page.fill('#spokenOutput', spoken + ' EXTRA.');
t = Date.now();
await page.getByRole('button', { name: /^Play$/ }).click();
await page.waitForTimeout(25000); // first segment should be playing by now
const midState = await page.evaluate(() => document.body.innerText.includes('ON AIR') || document.body.innerText.includes('HOLD'));
console.log('mid-stream speaking:', midState);
await page.getByRole('button', { name: /^Stop$/ }).click();
await page.waitForTimeout(4000);
const after = await page.evaluate(() => ({
  standby: document.body.innerText.includes('STANDBY'),
  downloadWav: !!document.querySelector('button') && [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Download WAV')),
}));
console.log('after stop:', JSON.stringify(after));
await page.fill('#spokenOutput', spoken); // restore

const ok = firstAudioSecs !== null && Number(firstAudioSecs) < 60 && after.standby && !after.downloadWav;
console.log(ok ? 'STREAMING OK' : 'STREAMING ISSUE');
await browser.close();
process.exit(ok ? 0 : 1);
