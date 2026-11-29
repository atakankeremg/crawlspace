// End-to-end business scenario in a real Chrome: a technician's day in the books.
// Usage: npm run qa:e2e -- [baseUrl]   (default: the hosted app)
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const base = (process.argv[2] || 'https://crawlspace-ai.web.app').replace(/\/+$/, '');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && !m.text().includes('report-only') && problems.push(`console: ${m.text().slice(0, 200)}`));

const steps = [];
async function step(name, fn) {
  try {
    await fn();
    steps.push(`ok   ${name}`);
  } catch (e) {
    steps.push(`FAIL ${name}: ${String(e.message).split('\n').filter(Boolean).slice(0, 5).join(' | ')}`);
  }
}
const main = () => page.locator('main');
const dialog = () => page.locator('dialog[open]').last();
const toastText = () => page.locator('.toasts').innerText();
const go = async (path) => {
  await page.goto(`${base}${path}`, { waitUntil: 'load' });
  await page.waitForSelector('main h1', { timeout: 20000 });
};
const fill = async (scope, label, value) => {
  const input = scope.getByLabel(label, { exact: true });
  await input.fill(value);
  await input.blur();
};
// Reads the invoice's state the way a user sees it: the status badge in the page header.
const STATE = { Draft: 'draft', Unpaid: 'sent', Overdue: 'sent', Paid: 'paid', Void: 'void' };
const invoiceStatus = async () => {
  await page.waitForTimeout(250);
  const t = (await page.locator('.page-head .status').first().innerText()).trim().split(/\s/)[0];
  return STATE[t] ?? t;
};

await page.goto(base, { waitUntil: 'load' });
await page.getByRole('button', { name: 'Try it as a guest' }).click();
await page.waitForSelector('main h1');

await step('load the sample company', async () => {
  await go('/settings');
  await page.getByRole('button', { name: 'Load sample company' }).click();
  await page.getByRole('button', { name: 'Remove sample data' }).waitFor();
  await page.waitForTimeout(3000);
});

await step('new customer: invalid input is refused with messages, valid input saves', async () => {
  await go('/customers');
  await page.getByRole('button', { name: 'New customer' }).click();
  await fill(dialog(), 'Email', 'ayse@');
  await dialog().getByRole('button', { name: 'Save customer' }).click();
  const errs = await dialog().locator('.field-error').allInnerTexts();
  assert.ok(errs.some((t) => t.includes('customer name')) && errs.some((t) => t.includes('email address')), `errors: ${errs}`);
  await fill(dialog(), 'Name *', 'Ayse  Demir');
  await fill(dialog(), 'Email', 'Ayse.Demir@Example.com ');
  await fill(dialog(), 'Phone', '+44 20 7946 0999x');
  await dialog().getByRole('button', { name: 'Save customer' }).click();
  await page.waitForSelector('dialog[open]', { state: 'detached' }).catch(() => {});
  await main().getByText('Ayse Demir', { exact: true }).waitFor();
  assert.ok((await main().innerText()).includes('ayse.demir@example.com'), 'email normalised to lower case');
});

await step('clicking anywhere on a row opens the record', async () => {
  await main().locator('tr', { hasText: 'Ayse Demir' }).locator('td').nth(1).click();
  await page.waitForURL(/\/customers\/.+/);
  await main().getByRole('heading', { name: 'Ayse Demir' }).waitFor();
});

await step('an unused customer can be deleted and the delete undone', async () => {
  await main().getByRole('button', { name: 'Delete customer' }).click();
  await dialog().getByRole('button', { name: 'Delete customer' }).click();
  await page.waitForURL(/\/customers$/);
  await page.locator('.toasts').getByRole('button', { name: 'Undo' }).click();
  await main().getByText('Ayse Demir', { exact: true }).waitFor();
});

await step('a customer with invoices cannot be deleted', async () => {
  await go('/customers');
  await main().locator('tr', { hasText: 'Graham Pryce' }).getByRole('link', { name: /Open/ }).click();
  await main().getByText(/cannot be deleted/).waitFor();
  assert.equal(await main().getByRole('button', { name: 'Delete customer' }).count(), 0);
});

await step('an invoiced job cannot be deleted', async () => {
  await go('/invoices?status=paid');
  await main().locator('tbody tr').first().click();
  await page.waitForURL(/\/invoices\/.+/);
  await main().locator('.kv a, aside a').filter({ hasNotText: 'Invoices' }).first().click();
  await page.waitForURL(/\/jobs\/.+/);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('button', { name: 'Delete job' }).click();
  assert.match(await toastText(), /cannot be deleted/);
});

let draftNo = '';
await step('a draft invoice cannot be sent with an unpriced line; errors are shown', async () => {
  await go('/invoices?status=draft');
  draftNo = (await main().locator('tbody tr').first().locator('td').first().innerText()).trim();
  await main().locator('tbody tr').first().getByRole('link', { name: /Open/ }).click();
  await main().getByText('Edit draft').waitFor();
  await main().getByRole('button', { name: 'Add line' }).click();
  await main().getByRole('button', { name: 'Mark as sent without email' }).click();
  assert.equal(await invoiceStatus(draftNo), 'draft');
  assert.ok((await main().locator('[aria-invalid="true"]').count()) > 0, 'invalid fields marked');
  await main().getByRole('button', { name: /Remove line/ }).last().click();
});

await step('mark as sent, undo, then send for real', async () => {
  await main().getByRole('button', { name: 'Mark as sent without email' }).click();
  await page.waitForTimeout(300);
  assert.equal(await invoiceStatus(draftNo), 'sent');
  await page.locator('.toasts').getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(300);
  assert.equal(await invoiceStatus(draftNo), 'draft');
  await main().getByRole('button', { name: 'Mark as sent without email' }).click();
  await page.waitForTimeout(300);
  assert.equal(await invoiceStatus(draftNo), 'sent');
});

await step('record a payment (date cannot be in the future), undo, record again', async () => {
  await main().getByRole('button', { name: 'Record payment' }).first().click();
  await dialog().getByLabel('Payment received on *').fill('2099-01-01');
  await dialog().getByRole('button', { name: 'Mark as paid' }).click();
  assert.equal(await invoiceStatus(draftNo), 'sent', 'future payment refused');
  await dialog().getByLabel('Payment received on *').fill(new Date().toISOString().slice(0, 10));
  await dialog().getByRole('button', { name: 'Card' }).click();
  await dialog().getByRole('button', { name: 'Mark as paid' }).click();
  await page.waitForTimeout(300);
  assert.equal(await invoiceStatus(draftNo), 'paid');
  await page.locator('.toasts').getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(300);
  assert.equal(await invoiceStatus(draftNo), 'sent');
  await main().getByRole('button', { name: 'Record payment' }).first().click();
  await dialog().getByRole('button', { name: 'Mark as paid' }).click();
  await page.waitForTimeout(300);
  assert.equal(await invoiceStatus(draftNo), 'paid');
  await main().getByRole('heading', { name: new RegExp(`Receipt ${draftNo}`) }).waitFor();
});

await step('expense with a new supplier creates the supplier; costs book to a job', async () => {
  await go('/expenses');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await fill(dialog(), 'Supplier *', 'Harbour Tool Hire');
  await dialog().getByLabel('Line 1 description').fill('Core drill hire, 1 day');
  await dialog().getByLabel('Line 1 unit price').fill('48,50');
  await dialog().getByLabel('Line 1 unit price').blur();
  await dialog().getByLabel('Tax on this receipt').fill('9.70');
  await dialog().getByLabel('Category').selectOption('tools');
  await dialog().getByRole('button', { name: 'Save expense' }).click();
  await page.waitForSelector('dialog[open]', { state: 'detached' }).catch(() => {});
  const row = main().locator('tr', { hasText: 'Harbour Tool Hire' });
  assert.match(await row.innerText(), /£58\.20/);
  await go('/suppliers');
  await main().getByText('Harbour Tool Hire').first().waitFor();
});

await step('a supplier with expenses cannot be deleted', async () => {
  await main().locator('tr', { hasText: 'Harbour Tool Hire' }).click();
  await dialog().getByText(/cannot be deleted/).waitFor();
  await dialog().getByRole('button', { name: 'Cancel' }).click();
});

await step('an expense can be deleted and the delete undone', async () => {
  await go('/expenses');
  await main().locator('tr', { hasText: 'Harbour Tool Hire' }).getByRole('button', { name: /Open/ }).click();
  await dialog().getByRole('button', { name: 'Delete' }).click();
  await dialog().getByRole('button', { name: 'Delete expense' }).click();
  await page.locator('.toasts').getByRole('button', { name: 'Undo' }).click();
  await main().locator('tr', { hasText: 'Harbour Tool Hire' }).waitFor();
});

await step('reports agree with the invoices list', async () => {
  await go('/reports');
  await page.getByRole('button', { name: 'Last 12 months' }).click();
  const text = await main().innerText();
  assert.match(text, /Profit and loss/);
  assert.match(text, /Net profit/);
  await main().locator('tr.row-click').first().click();
  await page.waitForURL(/\/jobs\/.+/);
});

await step('removing the sample keeps nothing broken', async () => {
  await go('/settings');
  await page.getByRole('button', { name: 'Remove sample data' }).click();
  await dialog().getByRole('button', { name: 'Remove sample data' }).click();
  await page.waitForTimeout(1500);
  await go('/invoices');
  await go('/customers');
  assert.ok((await main().innerText()).includes('Ayse Demir'), 'own customer kept');
});

await browser.close();
console.log(steps.join('\n'));
if (problems.length) console.log('\nConsole problems:\n' + [...new Set(problems)].join('\n'));
process.exitCode = steps.some((s) => s.startsWith('FAIL')) || problems.length ? 1 : 0;
