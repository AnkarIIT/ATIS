import { chromium } from 'playwright-core';
import fs from 'node:fs';

const workerFile = fs.readdirSync('/home/ankarranjan/Code/ATIS/dist/assets').find((f) => f.startsWith('kokoroWorker-'));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));

let externalBlocked = 0;
await page.route('**/*', (route) => {
  const url = route.request().url();
  if (url.startsWith('http://localhost:3000') || url.startsWith('blob:') || url.startsWith('data:')) return route.continue();
  externalBlocked += 1;
  return route.abort();
});

await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('text=Generate Output', { timeout: 30000 });
await page.click('text=Generate Output');
await page.waitForSelector('textarea#spokenOutput', { timeout: 15000 });
const spoken = await page.evaluate(() => document.querySelector('#spokenOutput').value);
console.log('spoken words:', spoken.trim().split(/\s+/).length, '| worker:', workerFile);

const logs = await page.evaluate(async ({ workerFile, spoken }) => {
  const out = [];
  const t0 = performance.now();
  const stamp = (m) => out.push(`${((performance.now() - t0) / 1000).toFixed(1)}s ${m}`);
  const w = new Worker(`/assets/${workerFile}`, { type: 'module' });
  w.addEventListener('error', (e) => stamp('WORKER ERROR: ' + (e.message || 'unknown')));
  const done = new Promise((resolve) => {
    const timer = setTimeout(() => { stamp('TIMEOUT 600s'); resolve('timeout'); }, 600000);
    w.addEventListener('message', (e) => {
      const d = e.data;
      if (d.type === 'progress') stamp(`progress ${d.phase} ${d.progress ?? '-'} ${d.message}`);
      else if (d.type === 'result') { stamp(`RESULT wavbytes=${d.wavBuffer.byteLength}`); clearTimeout(timer); resolve('result'); }
      else if (d.type === 'error') { stamp('ERROR: ' + String(d.error).slice(0, 300)); clearTimeout(timer); resolve('error'); }
    });
  });
  w.postMessage({ id: 1, type: 'synthesize', text: spoken, voice: 'am_michael', speed: 1.0 });
  const r = await done;
  w.terminate();
  return { result: r, logs: out };
}, { workerFile, spoken });
console.log(logs.logs.join('\n'));
console.log('final:', logs.result, '| external_blocked:', externalBlocked);
await browser.close();
