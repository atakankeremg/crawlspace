// Accessibility + smoke audit: axe-core (WCAG 2.2 AA) on every page, light and dark, desktop and phone,
// plus horizontal overflow and console errors. Uses the installed Chrome.
// Usage: npm run qa:a11y -- [baseUrl]   (default: the hosted app)
import { chromium } from 'playwright-core';
import axe from 'axe-core';
import { writeFile } from 'node:fs/promises';

const base = (process.argv[2] || 'https://crawlspace-ai.web.app').replace(/\/+$/, '');
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const routes = ['/', '/jobs', '/follow-ups', '/invoices', '/expenses', '/reports', '/customers', '/suppliers', '/equipment', '/privacy', '/settings', '/nope'];
const sizes = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const report = [];

for (const theme of ['light', 'dark']) {
  for (const [sizeName, viewport] of Object.entries(sizes)) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce', bypassCSP: true, colorScheme: theme });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text().slice(0, 160)}`));

    await page.goto(base, { waitUntil: 'load' });
    await page.waitForSelector('main h1, .welcome', { timeout: 20000 });
    // Welcome screen: audit it, then continue as a guest.
    const guest = page.getByRole('button', { name: 'Try it as a guest' });
    if (await guest.isVisible().catch(() => false)) {
      report.push(await audit(page, `welcome`, theme, sizeName, errors));
      await guest.click();
      await page.waitForSelector('main h1', { timeout: 20000 });
    }
    await page.evaluate((t) => {
      const s = JSON.parse(localStorage.getItem('crawlspace.settings.v1') || '{}');
      localStorage.setItem('crawlspace.settings.v1', JSON.stringify({ ...s, theme: t }));
    }, theme);
    // Fill every screen with the fictional sample company.
    await page.goto(`${base}/settings`, { waitUntil: 'load' });
    const load = page.getByRole('button', { name: 'Load sample company' });
    await load.waitFor({ timeout: 20000 });
    await load.click();
    await page.getByRole('button', { name: 'Remove sample data' }).waitFor({ timeout: 20000 });
    // Let the writes reach the local database before the next full page load.
    await page.waitForTimeout(4000);

    for (const route of routes) {
      await page.goto(`${base}${route}`, { waitUntil: 'load' });
      await page.waitForSelector('main h1', { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(900);
      report.push(await audit(page, route, theme, sizeName, errors));
    }
    // A draft invoice (editable lines), the expense form and the customer form, with errors shown.
    await page.goto(`${base}/invoices?status=draft`, { waitUntil: 'load' });
    await page.locator('tbody a').first().click();
    await page.waitForSelector('text=Edit draft', { timeout: 15000 });
    report.push(await audit(page, '/invoices/:draft', theme, sizeName, errors));
    await page.goto(`${base}/expenses`, { waitUntil: 'load' });
    await page.getByRole('button', { name: 'Add expense' }).click();
    await page.getByRole('button', { name: 'Save expense' }).click();
    await page.waitForSelector('dialog[open] .field-error');
    report.push(await audit(page, 'expense-dialog-errors', theme, sizeName, errors));
    await page.goto(`${base}/customers`, { waitUntil: 'load' });
    await page.getByRole('button', { name: 'New customer' }).click();
    await page.getByRole('button', { name: 'Save customer' }).click();
    await page.waitForSelector('dialog[open] .field-error');
    report.push(await audit(page, 'customer-dialog-errors', theme, sizeName, errors));
    // A blank job page and the quick note dialog.
    await page.goto(`${base}/jobs`, { waitUntil: 'load' });
    await page.getByRole('button', { name: 'New job' }).first().click();
    await page.waitForSelector('textarea[aria-label="Site note"]', { timeout: 15000 });
    report.push(await audit(page, '/jobs/:new', theme, sizeName, errors));
    await page.getByRole('button', { name: 'Quick note' }).first().click();
    await page.waitForSelector('dialog[open]');
    report.push(await audit(page, 'quick-note-dialog', theme, sizeName, errors));
    await context.close();
  }
}

async function audit(page, name, theme, size, errors) {
  await page.addScriptTag({ content: axe.source });
  const result = await page.evaluate(async () =>
    axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } }),
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const errs = errors.splice(0);
  return {
    name,
    theme,
    size,
    overflow,
    errors: errs,
    violations: result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} :: ${(n.failureSummary || '').split('\n').slice(1, 3).join(' ').slice(0, 220)}`),
    })),
  };
}

await browser.close();
await writeFile(new URL('../a11y-report.json', import.meta.url), JSON.stringify(report, null, 2));
process.exitCode = report.some((r) => r.violations.length || r.overflow > 1) ? 1 : 0;
const bad = report.filter((r) => r.violations.length || r.overflow > 1 || r.errors.length);
console.log(`audited ${report.length} views; ${bad.length} with issues`);
for (const r of bad) {
  console.log(`\n# ${r.name} [${r.theme} ${r.size}] overflow=${r.overflow}`);
  for (const e of r.errors) console.log(`  ! ${e}`);
  for (const v of r.violations) console.log(`  - ${v.impact} ${v.id}: ${v.help}\n      ${v.nodes.join('\n      ')}`);
}
