import { chromium } from 'playwright-core';
import fs from 'node:fs';

const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + String(e).slice(0, 250)));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text().slice(0, 250)); });

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`); cond ? pass++ : fail++; };
const workerFile = fs.readdirSync('/home/ankarranjan/Code/ATIS/dist/assets').find((f) => f.startsWith('kokoroWorker-'));

await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('text=Generate Output', { timeout: 60000 });
await page.waitForTimeout(2500); // let SW register

// 1. Full WAV generation via UI
await page.getByRole('button', { name: /Generate Output/ }).click();
await page.waitForSelector('textarea#spokenOutput', { timeout: 15000 });
const words = await page.evaluate(() => document.querySelector('#spokenOutput').value.trim().split(/\s+/).length);
let t = Date.now();
await page.getByRole('button', { name: /Generate WAV/ }).first().click();
await page.waitForSelector('button:has-text("Download WAV")', { timeout: 540000 });
check('UI Generate WAV completes', true, `${words} words in ${((Date.now() - t) / 1000).toFixed(0)}s`);

// 2. Other voices via worker directly (seeded voice files)
for (const voice of ['bf_emma', 'bm_george']) {
  const r = await page.evaluate(async ({ workerFile, voice }) => {
    const t0 = performance.now();
    const w = new Worker(`/assets/${workerFile}`, { type: 'module' });
    const done = new Promise((resolve) => {
      const timer = setTimeout(() => resolve('timeout'), 240000);
      w.addEventListener('message', (e) => {
        if (e.data.type === 'result') { clearTimeout(timer); resolve('ok:' + e.data.wavBuffer.byteLength); }
        if (e.data.type === 'error') { clearTimeout(timer); resolve('err:' + String(e.data.error).slice(0, 120)); }
      });
    });
    w.postMessage({ id: 9, type: 'synthesize', text: 'Wind two seven zero degrees at seven knots. QNH one zero one seven.', voice, speed: 1.0 });
    const res = await done;
    w.terminate();
    return { res, secs: ((performance.now() - t0) / 1000).toFixed(1) };
  }, { workerFile, voice });
  check(`voice ${voice} synthesizes`, r.res.startsWith('ok'), `${r.secs}s ${r.res}`);
}

// 3. Batch ZIP export (ARR+DEP, both fresh texts)
t = Date.now();
const zipDl = page.waitForEvent('download', { timeout: 540000 }).catch(() => null);
await page.getByRole('button', { name: /ZIP Pack/ }).click();
const dl = await zipDl;
check('batch ZIP downloads', !!dl, dl ? `${await dl.suggestedFilename()} in ${((Date.now() - t) / 1000).toFixed(0)}s` : 'timeout');

// 4. History replay
await page.getByRole('button', { name: /^History/ }).click();
await page.waitForTimeout(800);
const body = await page.evaluate(() => document.body.innerText);
check('history has WAV+PDF entries', body.includes('WAV') && body.includes('PDF'));
const replay = page.getByRole('button', { name: /Replay/ }).first();
if (await replay.count()) {
  await replay.click();
  await page.waitForTimeout(3000);
  const stopVisible = await page.getByRole('button', { name: /^Stop$/ }).count();
  check('history replay starts (Stop button)', stopVisible > 0);
  if (stopVisible) await page.getByRole('button', { name: /^Stop$/ }).first().click();
} else check('history replay starts (Stop button)', false, 'no Replay button');

// 5. Offline: block all external, reload (SW shell), worker synth from cache
await page.route('**/*', (route) => {
  const url = route.request().url();
  if (url.startsWith('http://localhost:3000') || url.startsWith('blob:') || url.startsWith('data:')) return route.continue();
  return route.abort();
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('text=Generate Output', { timeout: 60000 });
check('offline reload loads app (SW shell)', true);
const off = await page.evaluate(async ({ workerFile }) => {
  const t0 = performance.now();
  const w = new Worker(`/assets/${workerFile}`, { type: 'module' });
  const done = new Promise((resolve) => {
    const timer = setTimeout(() => resolve('timeout'), 240000);
    w.addEventListener('message', (e) => {
      if (e.data.type === 'result') { clearTimeout(timer); resolve('ok'); }
      if (e.data.type === 'error') { clearTimeout(timer); resolve('err:' + String(e.data.error).slice(0, 150)); }
    });
  });
  w.postMessage({ id: 3, type: 'synthesize', text: 'Visibility eight hundred meters. Fog.', voice: 'am_michael', speed: 1.0 });
  const r = await done;
  w.terminate();
  return { r, secs: ((performance.now() - t0) / 1000).toFixed(1) };
}, { workerFile });
check('offline TTS synthesis from local cache', off.r === 'ok', `${off.secs}s ${off.r}`);

console.log(`\n=== TTS tests: ${pass} passed, ${fail} failed ===`);
console.log('errors:', errors.length);
for (const e of errors.slice(0, 10)) console.log('  ' + e);
await browser.close();
process.exit(fail ? 1 : 0);
