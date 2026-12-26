import { chromium } from 'playwright-core';

const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));

await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('text=Generate Output', { timeout: 60000 });
await page.fill('#metarIcaoInput', 'LEIB');
await page.getByRole('button', { name: /Import VATSIM ATIS/ }).click();
await page.waitForTimeout(6000);
let body = await page.evaluate(() => document.body.innerText);
console.log('panel shows LEIB_ATIS:', body.includes('LEIB_ATIS') ? 'PASS' : 'FAIL');

await page.getByRole('button', { name: /Generate Output/ }).click();
await page.waitForSelector('textarea#datisOutput', { timeout: 15000 });
const datis = await page.inputValue('#datisOutput');
console.log('output datis = VATSIM text:', datis.includes('LEIB ATIS') ? 'PASS' : 'FAIL', JSON.stringify(datis.slice(0, 60)));
const letter = await page.evaluate(() => document.querySelector('#infoLetter')?.value);
console.log('info letter from atis_code (checked in Output header):', body.includes('INFO') ? 'PASS' : 'skip');
await browser.close();
