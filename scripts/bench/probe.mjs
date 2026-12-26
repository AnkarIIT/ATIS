import { chromium } from 'playwright-core';

const flagSets = {
  none: [],
  'disable-gpu': ['--disable-gpu'],
  'disable-webgpu-feature': ['--disable-features=WebGPU'],
  'swiftshader-webgl': ['--use-gl=angle', '--use-angle=swiftshader-webgl'],
  blocklist: ['--disable-gpu-watchdog', '--enable-unsafe-swiftshader'],
};
for (const [name, args] of Object.entries(flagSets)) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', ...args] });
  const page = await browser.newPage();
  await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
  const r = await page.evaluate(async () => {
    let adapter = 'n/a';
    if ('gpu' in navigator) {
      try {
        const a = await Promise.race([
          navigator.gpu.requestAdapter(),
          new Promise((res) => setTimeout(() => res('TIMEOUT-10s'), 10000)),
        ]);
        adapter = a === 'TIMEOUT-10s' ? a : a ? 'ok:' + (a.info?.device ?? a.info?.description ?? 'adapter') : 'null';
      } catch (e) { adapter = 'err:' + String(e).slice(0, 80); }
    }
    return { hasGpu: 'gpu' in navigator, isolated: self.crossOriginIsolated, adapter };
  });
  console.log(name, JSON.stringify(r));
  await browser.close();
}
