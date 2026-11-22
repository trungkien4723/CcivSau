import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const outDir = '/home/ntrungkien4723/.cache/tmp/opencode/civsau-shots';
mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium-browser',
  headless: true,
  userDataDir: '/home/ntrungkien4723/snap/chromium/common/civsau-puppeteer',
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  defaultViewport: { width: 1440, height: 900 },
});
const page = await browser.newPage();
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => {
  await wait(350);
  await page.screenshot({ path: `${outDir}/${name}.png` });
  console.log('shot:', name);
};
const clickText = async (text) => {
  const clicked = await page.evaluate((t) => {
    const buttons = [...document.querySelectorAll('button')];
    const b = buttons.find((x) => x.textContent?.includes(t) && !x.disabled && x.offsetParent !== null);
    if (!b) return false;
    b.click();
    return true;
  }, text);
  if (!clicked) throw new Error(`Button not found: ${text}`);
};

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle0' });
await shot('01-menu');

await clickText('New Game');
await page.waitForSelector('.setup-screen');
await shot('02-setup');

const picked = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.civ-card')];
  const vietnam = cards.find((c) => c.textContent?.includes('Vietnam')) ?? cards[0];
  vietnam.click();
  return vietnam.textContent?.slice(0, 40);
});
console.log('picked civ:', picked);

await clickText('Start Game');
await page.waitForSelector('.game-screen', { timeout: 20000 });
await page.waitForFunction(() => document.querySelectorAll('canvas').length > 0);
await wait(1400);
await shot('03-game');

// Select the starting Settler and found the capital.
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.tool-btn')];
  btns.find((b) => b.textContent?.includes('Next unit'))?.click();
});
await wait(600);
await shot('04-settler');
const founded = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Found City'));
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
});
console.log('founded city:', founded);
await wait(1200);
await shot('05-capital');

// Open research panel.
await clickText('Research');
await page.waitForSelector('.modal-panel');
await shot('06-research');

// Pick a technology from the first available card.
const tech = await page.evaluate(() => {
  const card = document.querySelector('.tech-card.available');
  card?.click();
  return card?.textContent?.slice(0, 30) ?? null;
});
console.log('researching:', tech);
await wait(500);
await page.keyboard.press('Escape');
await wait(400);

// City list and city panel.
await clickText('Cities');
await page.waitForSelector('.city-list-row');
await shot('07-cities');
await page.evaluate(() => {
  document.querySelector('.city-list-row')?.click();
});
await wait(700);
await shot('08-city-panel');

// Queue a unit from the city panel.
const queued = await page.evaluate(() => {
  const tabs = [...document.querySelectorAll('.tab')];
  tabs.find((t) => t.textContent?.includes('Units'))?.click();
  return true;
});
await wait(400);
const queuedUnit = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.option-row')];
  const row = rows.find((r) => !r.classList.contains('disabled'));
  const btn = row ? [...row.querySelectorAll('button')].find((b) => b.textContent?.includes('Queue')) : null;
  btn?.click();
  return row?.textContent?.slice(0, 50) ?? null;
});
console.log('queued:', queued, queuedUnit);
await shot('09-units-tab');
await page.keyboard.press('Escape');
await wait(400);

// End a few turns: choose research, civic, production when prompted.
for (let i = 0; i < 3; i++) {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.next-turn')][0];
    if (btn) btn.click();
  });
  await wait(800);
  // Choose cheapest research if prompted.
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.modal .option-row button')][0];
    if (btn) btn.click();
  });
  await wait(300);
  // Close modal if still open.
  await page.evaluate(() => document.querySelector('.modal-close')?.click());
  await wait(300);
  // Choose civic if prompted.
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.modal .option-row button')][0];
    if (btn) btn.click();
  });
  await wait(300);
  await page.evaluate(() => document.querySelector('.modal-close')?.click());
  await wait(300);
  // Choose production if prompted.
  await page.evaluate(() => {
    const row = [...document.querySelectorAll('.option-row')].find((r) => r.textContent?.includes('Warrior') || r.textContent?.includes('Slinger') || r.textContent?.includes('Builder'));
    const btn = row?.querySelector('button');
    if (btn) btn.click();
  });
  await wait(300);
  await page.evaluate(() => document.querySelector('.modal-close')?.click());
  await wait(1800);
}
await shot('10-after-turns');

// Next unit panel.
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.tool-btn')];
  btns.find((b) => b.textContent?.includes('Next unit'))?.click();
});
await wait(600);
await shot('11-unit-panel');

// Government and religion panels.
await clickText('Government');
await page.waitForSelector('.modal-panel');
await shot('12-government');
await page.keyboard.press('Escape');
await wait(300);
await clickText('Rankings');
await page.waitForSelector('.modal-panel');
await shot('13-rankings');
await page.keyboard.press('Escape');
await wait(300);

// Mobile viewport check.
await page.setViewport({ width: 390, height: 844 });
await wait(900);
await shot('14-mobile');
console.log('game screen still mounted:', await page.evaluate(() => !!document.querySelector('.game-screen')));

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
