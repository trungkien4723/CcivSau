import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium-browser', headless: true, userDataDir: '/home/ntrungkien4723/snap/chromium/common/civsau-pwa-test' });
const page = await browser.newPage();
await page.setOfflineMode(true);
await page.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded', timeout: 15000 }).catch((e) => console.log('goto offline failed:', e.message));
await new Promise((r) => setTimeout(r, 1000));
const text = await page.evaluate(() => document.body.innerText.slice(0, 200));
console.log(JSON.stringify({ offlineText: text, hasMenu: text.includes('CcivSau') }, null, 2));
await browser.close();
