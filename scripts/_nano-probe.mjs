import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--user-data-dir=C:/Users/ataka/crawlspace-rec/chrome-data', '--remote-debugging-port=9333', '--no-first-run', '--no-default-browser-check',
  '--window-position=-2600,0', '--window-size=1920,1080', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', 'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
chrome.stderr.on('data', (d) => { if (String(d).includes('DevTools')) console.log(String(d).trim()); });
chrome.on('exit', (c) => console.log('chrome exited', c));
let ok = false;
for (let i = 0; i < 30 && !ok; i++) { await new Promise((r) => setTimeout(r, 1000)); ok = await fetch('http://127.0.0.1:9333/json/version').then(() => true, () => false); }
console.log('cdp up', ok, 'exit', chrome.exitCode);
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const ctx = browser.contexts()[0];
const p = ctx.pages()[0] ?? (await ctx.newPage());
await p.goto('https://crawlspace-ai.web.app', { waitUntil: 'load' });
for (let i = 0; i < 12; i++) {
  const a = await p.evaluate(async () => (typeof LanguageModel === 'undefined' ? 'no-api' : await LanguageModel.availability({ expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] })));
  console.log(i, a);
  if (a === 'available') {
    const t0 = Date.now();
    const r = await p.evaluate(async () => { const s = await LanguageModel.create({ expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] }); return s.prompt('Say hello in five words.'); });
    console.log('prompt ok in', Date.now() - t0, 'ms:', r);
    break;
  }
  await p.waitForTimeout(5000);
}
await browser.close();
chrome.kill();
