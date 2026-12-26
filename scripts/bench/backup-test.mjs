import { chromium } from 'playwright-core';

const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));

await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('text=Generate Output', { timeout: 60000 });
await page.getByRole('button', { name: /Generate Output/ }).click();
await page.waitForSelector('textarea#spokenOutput', { timeout: 15000 });

// Create a history entry via PDF export (fast, no TTS)
const pdfDl = page.waitForEvent('download', { timeout: 30000 });
await page.getByRole('button', { name: /Download PDF/ }).click();
await pdfDl;
await page.getByRole('button', { name: /^History/ }).click();
await page.waitForTimeout(800);
let body = await page.evaluate(() => document.body.innerText);
console.log('entry created:', body.includes('saved') ? 'PASS' : 'FAIL');

// Export backup
const zipDl = page.waitForEvent('download', { timeout: 30000 });
await page.getByRole('button', { name: /Export backup/ }).click();
const zip = await zipDl;
const zipPath = '/tmp/opencode/history-backup-test.zip';
await zip.saveAs(zipPath);
console.log('backup downloaded:', await zip.suggestedFilename());

// Clear all
await page.getByRole('button', { name: /^Clear all$/ }).click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: /Confirm clear/ }).click();
await page.waitForTimeout(800);
body = await page.evaluate(() => document.body.innerText);
console.log('cleared:', body.includes('No saved WAV or PDF exports yet') ? 'PASS' : 'FAIL');

// Import backup
await page.setInputFiles('input[aria-label="Import history backup ZIP"]', zipPath);
await page.waitForTimeout(1500);
body = await page.evaluate(() => document.body.innerText);
console.log('restored after import:', body.includes('PDF') && !body.includes('No saved WAV') ? 'PASS' : 'FAIL');

// Restored PDF actually downloads (blob round-tripped through IndexedDB)
const pdf2 = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
// Entry PDF download buttons carry title="Download <name>.pdf"; avoid the
// "PDF" filter chip and the "Download a ZIP backup..." export button.
await page.locator('button[title$=".pdf"]').first().click();
const dl2 = await pdf2;
console.log('restored PDF downloads:', dl2 ? 'PASS ' + (await dl2.suggestedFilename()) : 'FAIL');

// Re-import same file: duplicates skipped, count unchanged
await page.setInputFiles('input[aria-label="Import history backup ZIP"]', zipPath);
await page.waitForTimeout(1200);
body = await page.evaluate(() => document.body.innerText);
console.log('duplicate import handled:', body.includes('duplicates') ? 'PASS' : 'FAIL');
await browser.close();
