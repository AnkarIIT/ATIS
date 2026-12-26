import { chromium } from 'playwright-core';

const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

const fmt = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}Z`;
};
const oldObs = fmt(new Date(Date.now() - 3 * 3600e3));
const freshObs = fmt(new Date(Date.now() - 10 * 60000));

await page.route('**/api/metar*', async (route) => {
  const url = new URL(route.request().url());
  const icao = url.searchParams.get('icao') || 'VIDP';
  const obs = icao === 'VOHS' ? freshObs : oldObs;
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      icaoId: icao, name: 'Mock', rawOb: `METAR ${icao} ${obs} 27007KT 0800 FG VV002 10/09 Q1017 NOSIG`,
      obsTime: null, reportTime: null, wdir: 270, wspd: 7, wgst: null, visib: 0.5,
      wxString: 'FG', clouds: [], temp: 10, dewp: 9, altim: 1017, cached: false,
    }),
  });
});

await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('text=Generate Output', { timeout: 60000 });

await page.fill('#metarIcaoInput', 'VIDP');
await page.getByRole('button', { name: /Fetch METAR/ }).click();
await page.waitForTimeout(1500);
let body = await page.evaluate(() => document.body.innerText);
console.log('stale badge (VIDP 3h old):', /STALE · \d+ h/.test(body) ? 'PASS' : 'FAIL');

await page.fill('#metarIcaoInput', 'VOHS');
await page.getByRole('button', { name: /Fetch METAR/ }).click();
await page.waitForTimeout(1500);
body = await page.evaluate(() => document.body.innerText);
const freshOk = body.includes('min old') && !body.includes('STALE');
console.log('fresh badge (VOHS 10min old):', freshOk ? 'PASS' : 'FAIL');
await browser.close();
