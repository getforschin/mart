// Browser checks for the admin portal. Black box: drives the real screens like a shop owner would,
// then confirms the outcome through the API (never through the app's own code).
// Needs QA_ADMIN_URL (a running admin portal pointing at the SAME backend as QA_API_BASE).

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const num = (v) => Number(v);

export async function runUiScenarios(api, cfg, runId) {
  const tag = `QA-${runId}-UI`;
  const checks = [];
  const notes = [];
  const add = (desc, expected, actual, reqs, ok) => {
    const pass = ok ?? expected === actual;
    checks.push({ scenario: 'UI-01', reqs, desc, expected, actual, status: pass ? 'PASS' : 'FAIL' });
  };
  const result = { id: 'UI-01', title: 'Admin portal: purchase screen end to end', reqs: ['UIX-001', 'UIX-002', 'UIX-003'], checks, notes };

  let browser;
  const shots = join(cfg.reportDir, 'screenshots');
  mkdirSync(shots, { recursive: true });
  try {
    // Data prepared through the API so the screen has something to show.
    const supplier = await api.post('/api/v1/parties/suppliers', { name: `${tag}-SUPPLIER` });
    const product = await api.post('/api/v1/catalog/products', {
      name: `${tag}-RICE`,
      sku: `${tag}-RICE`,
      baseBarcode: `${tag}-RICE`,
      mrp: 90,
      saleRate: 90,
      purchaseRate: 60,
      gstPercent: 0,
      unit: 'PCS',
      isActive: true,
    });
    const stockBefore = async () => {
      // The screen's "Receive into" defaults to the warehouse, so count stock at every facility.
      const rows = await api.get('/api/v1/stock');
      return rows.filter((r) => r.productId === product.id).reduce((q, r) => q + num(r.quantityOnHand), 0);
    };
    const supplierDue = async () => {
      const rows = await api.get('/api/v1/parties/suppliers');
      return num(rows.find((s) => s.id === supplier.id)?.outstandingDue ?? NaN);
    };

    browser = await chromium.launch({ executablePath: cfg.browserPath, headless: true });
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    page.setDefaultTimeout(15000);

    // ---- login ----
    await page.goto(`${cfg.adminUrl}/purchases`);
    await page.getByLabel('Username or email').fill(cfg.username);
    await page.locator('input[type="password"]').fill(cfg.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('tab', { name: 'New purchase' }).waitFor();
    add('login with the operator account reaches the Purchases screen', true, true, ['UIX-001']);

    // ---- the supplier dropdown must offer every supplier (the original "supplier not coming" problem) ----
    const supplierSelect = page.locator('select').filter({ has: page.locator('option', { hasText: `${tag}-SUPPLIER` }) });
    const supplierOffered = (await supplierSelect.count()) > 0;
    add('purchase screen offers the supplier that exists in the system', true, supplierOffered, ['UIX-002']);
    if (!supplierOffered) await page.screenshot({ path: join(shots, 'ui-supplier-missing.png') });

    // ---- create a purchase through the screen ----
    if (supplierOffered) {
      const qty = 5;
      const rate = 60;
      const paid = 100;
      const base = await stockBefore();
      const dueBase = await supplierDue();

      await supplierSelect.selectOption({ label: `${tag}-SUPPLIER` });
      await page.getByPlaceholder('Name, SKU, barcode, brand').fill(`${tag}-RICE`);
      const productSelect = page.locator('select').filter({ has: page.locator('option', { hasText: `${tag}-RICE` }) });
      await productSelect.selectOption({ index: 0 });
      await page.getByLabel('Qty').fill(String(qty));
      await page.getByLabel('Purchase rate').fill(String(rate));
      await page.getByRole('button', { name: 'Add line' }).click();
      await page.getByLabel('Paid now').fill(String(paid));
      await page.getByRole('button', { name: 'Save purchase' }).click();
      await page.getByText('Purchase saved').waitFor();

      add('stock rose by the quantity purchased', base + qty, await stockBefore(), ['UIX-003'], undefined);
      add('supplier due = purchase total - paid now', dueBase + qty * rate - paid, await supplierDue(), ['UIX-003']);

      // History tab shows the bill with the right total.
      const historyText = await page.locator('body').innerText();
      add('purchase history shows the new bill for that supplier', true, historyText.includes(`${tag}-SUPPLIER`), ['UIX-003']);
      // The bill row must show what was paid and what is still due (not zeros).
      const rowText = await page.locator('tr', { hasText: `${tag}-SUPPLIER` }).first().innerText();
      add('history row shows the amount paid', true, rowText.includes('100.00'), ['UIX-003'], rowText.includes('100.00'));
      add('history row shows the amount still due', true, rowText.includes('200.00'), ['UIX-003'], rowText.includes('200.00'));
      if (!rowText.includes('200.00')) notes.push(`history row text: ${rowText.replace(/\s+/g, ' ')}`);
      await page.screenshot({ path: join(shots, 'ui-after-purchase.png') });
    }
  } catch (e) {
    checks.push({ scenario: 'UI-01', reqs: result.reqs, desc: 'browser scenario aborted', expected: 'no error', actual: String(e.message).split('\n')[0], status: 'ERROR' });
    try {
      // best-effort evidence for debugging
      const pages = browser?.contexts()[0]?.pages() ?? [];
      if (pages[0]) await pages[0].screenshot({ path: join(shots, 'ui-error.png') });
    } catch {
      /* ignore */
    }
  } finally {
    await browser?.close();
  }
  return result;
}
