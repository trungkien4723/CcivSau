import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium-browser', headless: true, userDataDir: '/home/ntrungkien4723/snap/chromium/common/civsau-pwa-test' });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle0' });
const reg = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return { supported: false };
  const r = await navigator.serviceWorker.register('./sw.js');
  await navigator.serviceWorker.ready;
  return { supported: true, scope: r.scope, active: r.active?.state };
});
await new Promise((resolve) => setTimeout(resolve, 1500));
const cached = await page.evaluate(async () => {
  const names = await caches.keys();
  const cache = await caches.open(names[0]);
  return (await cache.keys()).map((r) => r.url);
});
await page.reload({ waitUntil: 'networkidle0' });
const sw = await page.evaluate(() => !!navigator.serviceWorker.controller);
console.log(JSON.stringify({ reg, cached, controlledAfterReload: sw, errors }, null, 2));
await browser.close();