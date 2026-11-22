import puppeteer from 'puppeteer-core';

const outDir = '/home/ntrungkien4723/.cache/tmp/opencode/civsau-shots';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium-browser', headless: true, userDataDir: '/home/ntrungkien4723/snap/chromium/common/civsau-puppeteer', args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'], defaultViewport: { width: 1440, height: 900 } });
const page = await browser.newPage();
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clickText = async (text) => {
  const clicked = await page.evaluate((t) => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.includes(t) && !x.disabled && x.offsetParent !== null);
    if (!b) return false;
    b.click();
    return true;
  }, text);
  if (!clicked) throw new Error(`Button not found: ${text}`);
};

await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle0' });
await clickText('New Game');
await page.waitForSelector('.setup-screen');
await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.civ-card')];
  const vietnam = cards.find((c) => c.textContent?.includes('Vietnam')) ?? cards[0];
  vietnam.click();
});
await clickText('Start Game');
await page.waitForSelector('.game-screen', { timeout: 20000 });
await wait(1500);

// Found capital: select settler first.
await page.evaluate(() => {
  const next = document.querySelector('.next-unit-btn');
  if (next) next.click();
});
await wait(500);
await clickText('Found City');
await wait(800);
// If city modal opened, close it.
await page.evaluate(() => document.querySelector('.modal-close')?.click());
await wait(300);

// Select warrior.
await page.click('.next-unit-btn');
await page.waitForFunction(() => {
  const p = document.querySelector('.unit-panel');
  return p && !p.classList.contains('hidden');
});

// Click empty tile: verify tile panel shows.
await page.evaluate(() => {
  const canvas = document.querySelector('.map-canvas');
  const rect = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: rect.left + rect.width / 2 + 150, clientY: rect.top + rect.height / 2, bubbles: true, cancelable: true }));
  canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: rect.left + rect.width / 2 + 150, clientY: rect.top + rect.height / 2, bubbles: true, cancelable: true }));
});
await wait(500);
const tilePanelText = await page.evaluate(() => {
  const p = document.querySelector('.tile-panel');
  return p && !p.classList.contains('hidden') ? p.innerText.trim().slice(0, 200) : '';
});

// Click same unit tile to switch selection back to unit.
await page.evaluate(() => {
  const canvas = document.querySelector('.map-canvas');
  const rect = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, bubbles: true, cancelable: true }));
  canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, bubbles: true, cancelable: true }));
});
await wait(300);
const selectedUnitAfter = await page.evaluate(() => {
  const p = document.querySelector('.unit-panel');
  return p && !p.classList.contains('hidden') && !p.innerText.includes('No unit');
});

// Escape clears selection.
await page.keyboard.press('Escape');
await wait(200);
const cleared = await page.evaluate(() => {
  return document.querySelector('.unit-panel')?.classList.contains('hidden') && document.querySelector('.city-panel')?.classList.contains('hidden') && document.querySelector('.tile-panel')?.classList.contains('hidden');
});

console.log(JSON.stringify({ tilePanelText, selectedUnitAfter, cleared, errors }, null, 2));
await browser.close();