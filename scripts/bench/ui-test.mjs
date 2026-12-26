import { chromium } from 'playwright-core';

const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + String(e).slice(0, 250)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text().slice(0, 250)); });

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
  cond ? pass++ : fail++;
};
const txt = async (sel) => (await page.locator(sel).first().innerText().catch(() => '')) || '';

await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('text=Generate Output', { timeout: 30000 });
check('app loads, builder visible', true);

// 1. Preset VIDP
await page.getByRole('button', { name: /VIDP Fog/ }).click();
await page.waitForTimeout(400);
check('preset VIDP header', (await txt('h1')).includes('VIDP'));

// 2. Raw METAR paste
await page.getByRole('button', { name: /Paste raw METAR/ }).click();
await page.fill('input[aria-label="Paste raw METAR or SPECI string"]', 'VIDP 190340Z 27007KT 0800 R29R/0550 FG VV002 10/09 Q1017 NOSIG');
await page.getByRole('button', { name: /Parse & Apply/ }).click();
await page.waitForTimeout(500);
const windDir = await page.inputValue('#windDirNum').catch(() => '');
const visKm = await page.inputValue('#visKmNum').catch(() => '');
const tempC = await page.inputValue('#tempC').catch(() => '');
const qnh = await page.inputValue('#qnhHpa').catch(() => '');
const rvr = await page.inputValue('#rvrMeters').catch(() => '');
const wx = await page.inputValue('#wxClouds').catch(() => '');
check('raw METAR applied (wind/vis/temp/qnh/rvr/wx)', windDir === '270' && visKm === '0.8' && tempC === '10' && qnh === '1017' && rvr === '0550' && wx.includes('FG') && wx.includes('VV002'), `dir=${windDir} vis=${visKm} tmp=${tempC} qnh=${qnh} rvr=${rvr} wx=${wx}`);

// 3. Validation: dew > temp
await page.fill('#dewPt', '15');
await page.waitForTimeout(300);
check('validation dew>temp advisory', (await txt('body')).includes('Dew point (15°C) cannot exceed'));
await page.fill('#dewPt', '09');

// 4. GRF mismatch: code 6 with WET contaminant on third 1
await page.selectOption('#t1Code', '6');
await page.waitForTimeout(300);
check('validation RWYCC6-vs-WET advisory', (await txt('body')).includes('RWYCC 6 indicates DRY'));
await page.selectOption('#t1Code', '5');

// 5. Info letter cycle
const letterBefore = await page.inputValue('#infoLetter');
await page.getByRole('button', { name: /\+1 Letter/ }).click();
await page.waitForTimeout(300);
const letterAfter = await page.inputValue('#infoLetter');
check('info letter cycles +1', letterBefore !== letterAfter, `${letterBefore} -> ${letterAfter}`);

// 6. Wind calm
await page.fill('#windSpdNum', '0');
await page.waitForTimeout(300);
check('calm wind in live D-ATIS', (await txt('body')).includes('WIND 00000KT'));
await page.fill('#windSpdNum', '7');

// 7. Output + manual edit + stale warning
await page.getByRole('button', { name: /Generate Output/ }).click();
await page.waitForSelector('textarea#spokenOutput', { timeout: 10000 });
const spoken0 = await page.inputValue('#spokenOutput');
check('output spoken non-empty', spoken0.trim().length > 50, `${spoken0.trim().split(/\s+/).length} words`);
await page.fill('#spokenOutput', spoken0 + ' EXTRA WORDS.');
await page.waitForTimeout(300);
check('manual edit badge', (await txt('body')).includes('Manual override'));
await page.getByRole('button', { name: /Back to Edit/ }).click();
await page.fill('#windSpdNum', '9');
await page.getByRole('button', { name: /Generate Output/ }).click();
await page.waitForTimeout(400);
check('stale override warning after param change', (await txt('body')).includes('may be out of sync'));
await page.getByRole('button', { name: /Sync outputs/ }).click();
await page.waitForTimeout(300);
check('sync outputs clears override', !(await page.inputValue('#spokenOutput')).includes('EXTRA WORDS'));

// 8. PDF export + history entry
const dlPromise = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
await page.getByRole('button', { name: /Download PDF/ }).click();
const dl = await dlPromise;
check('PDF download triggered', !!dl, dl ? await dl.suggestedFilename() : 'no download event');
await page.waitForTimeout(600);
await page.getByRole('button', { name: /^History/ }).click();
await page.waitForTimeout(500);
const histBody = await txt('body');
check('history shows PDF entry', histBody.includes('PDF') && histBody.includes('VIDP'));

// 9. History load entry
const loadBtn = page.getByRole('button', { name: /^Load$/ }).first();
if (await loadBtn.count()) {
  await loadBtn.click();
  await page.waitForSelector('textarea#spokenOutput', { timeout: 10000 });
  check('history Load opens Output', true);
} else check('history Load opens Output', false, 'no Load button');

// 10. Airports: add custom station
await page.getByRole('button', { name: /Aerodromes/ }).click();
await page.waitForTimeout(400);
await page.getByRole('button', { name: /Add station/ }).click();
await page.waitForSelector('#newIcao', { timeout: 10000 });
await page.fill('#newIcao', 'ZZZZ');
await page.fill('#newName', 'Testville');
await page.fill('#newTitle', 'Testville Municipal');
await page.fill('#newFreq', '120.700');
await page.fill('#newRunways', '09, 27, 09L');
await page.getByRole('button', { name: /^(Add|Save)/ }).last().click();
await page.waitForTimeout(600);
check('custom airport added to directory', (await txt('body')).includes('Testville'));

// 11. Persistence across reload
const icaoBefore = await page.evaluate(() => localStorage.getItem('atis_studio_draft_form_v1') || '');
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('text=Generate Output', { timeout: 30000 });
await page.waitForTimeout(400);
check('draft persisted across reload', (await page.inputValue('#airportSelect').catch(() => '')) !== '', await page.inputValue('#airportSelect').catch(() => 'n/a'));
await page.getByRole('button', { name: /Aerodromes/ }).click();
await page.waitForTimeout(400);
check('custom airport persisted across reload', (await txt('body')).includes('Testville'));

// 12. Phonetics view
await page.getByRole('button', { name: /RTF Ref/ }).click();
await page.waitForTimeout(400);
const ph = await txt('body');
check('phonetics reference renders', ph.includes('Alpha') && ph.includes('Zulu') && ph.includes('Braking action'));

// 13. Live METAR fetch (network dependent — graceful either way)
await page.getByRole('button', { name: /^Console$/ }).click();
await page.waitForTimeout(400);
const metarDownloaded = page.waitForResponse((r) => r.url().includes('/api/metar'), { timeout: 20000 }).catch(() => null);
await page.getByRole('button', { name: /Fetch METAR/ }).click();
const metarRes = await metarDownloaded;
await page.waitForTimeout(800);
const bodyAfterMetar = await txt('body');
check('live METAR: success banner or graceful error (no crash)', !!metarRes && (bodyAfterMetar.includes('METAR') || bodyAfterMetar.includes('Could not') || bodyAfterMetar.includes('No recent')), metarRes ? `http ${metarRes.status()}` : 'no response');

// 14. Mobile viewport overflow
const mob = await browser.newPage();
await mob.setViewportSize({ width: 390, height: 844 });
await mob.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
await mob.waitForSelector('text=Generate Output', { timeout: 30000 });
await mob.waitForTimeout(600);
const overflow = await mob.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
check('mobile: no horizontal overflow', overflow.sw <= overflow.iw + 1, `scrollWidth=${overflow.sw} innerWidth=${overflow.iw}`);

console.log(`\n=== UI tests: ${pass} passed, ${fail} failed ===`);
console.log('console/page errors:', errors.length);
for (const e of errors.slice(0, 15)) console.log('  ' + e);
await browser.close();
process.exit(fail ? 1 : 0);
