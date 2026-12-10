import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => { await page.goto('/'); });

test('LLM builds a brief without a visitor key and samples stay offline', async ({ page }) => {
  const input = 'We need a website for our new business launch.';
  let requests = 0;
  await page.route('**/api/llm', async route => {
    requests += 1;
    expect(route.request().postDataJSON()).toEqual({ input });
    await route.fulfill({ json: { findings: [{
      category: 'Deliverables', status: 'Confirmed', exact_quote: 'a website',
      risk_note: '', clarification_question: '', item_key: null,
    }] } });
  });

  await page.getByRole('button', { name: 'LLM API' }).click();
  await expect(page.getByLabel('LLM API key')).toHaveCount(0);
  await page.locator('textarea').fill(input);
  await page.getByRole('button', { name: 'Build brief' }).click();
  await expect(page.locator('li button').filter({ hasText: 'Confirmed' }).first()).toContainText('a website');

  await page.getByRole('button', { name: 'Email brief snippet', exact: true }).click();
  await expect(page.locator('li button').filter({ hasText: 'Confirmed' }).first()).toContainText('need a landing page');
  expect(requests).toBe(1);
});

for (const width of [1280, 375]) test('samples, pins, tooltips, edits and reset at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  for (const name of ['Vague one-line DM', 'Email brief snippet', 'Self-contradicting email']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Original message' })).toBeVisible();
    const expected = name === 'Vague one-line DM' ? 'website' : name === 'Email brief snippet' ? 'need a landing page' : '12+ pages including blogs, a shop, and a booking system';
    await expect(page.locator('li button').filter({ hasText: 'Confirmed' }).first()).toContainText(expected);
    const finding = page.locator('li button').filter({ hasText: 'Confirmed' }).first();
    await finding.click();
    await expect(page.locator('[data-hl="quote"]')).toBeInViewport();
    await expect(page.locator('[data-hl="quote"]')).not.toHaveText('');
    await expect(page.locator('[data-hl="vague"]').first()).toHaveAttribute('title', /.+/);
    const unclear = page.locator('li button').filter({ hasText: 'Unclear' }).first();
    await unclear.click();
    await expect(page.locator('[data-hl="quote"]')).toBeInViewport();
  }
  await page.getByRole('button', { name: 'brief', exact: true }).click();
  const field = page.locator('input[placeholder="To be confirmed…"]').first();
  await field.fill('My unconfirmed edit');
  await expect(field.locator('..')).toContainText('to be confirmed');
  for (const tab of ['triage', 'questions', 'brief']) await page.getByRole('button', { name: tab, exact: true }).click();
  await expect(field).toHaveValue('My unconfirmed edit');
  await page.getByRole('button', { name: 'Self-contradicting email', exact: true }).click();
  await page.getByRole('button', { name: 'brief', exact: true }).click();
  await expect(field).not.toHaveValue('My unconfirmed edit');
  await page.getByRole('button', { name: 'Near-empty message', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('too little context');
  await expect(page.getByRole('heading', { name: 'Original message' })).toHaveCount(0);
});

test('clipboard success and manual fallback', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Vague one-line DM', exact: true }).click();
  await page.getByRole('button', { name: 'questions', exact: true }).click();
  const question = await page.locator('ol li p').first().textContent();
  await page.getByRole('button', { name: 'copy', exact: true }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(question);
  await page.getByRole('button', { name: 'Copy all as message' }).click();
  const message = await page.locator('pre').textContent();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(message);
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('blocked'); }; });
  const dialog = page.waitForEvent('dialog');
  const click = page.getByRole('button', { name: 'copy', exact: true }).first().click();
  const prompt = await dialog;
  expect(prompt.type()).toBe('prompt');
  expect(prompt.message()).toBe('Copy this manually:');
  expect(prompt.defaultValue()).not.toBe('');
  await prompt.dismiss();
  await click;
});

for (const width of [375, 768, 1280]) test('layout and axe at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.getByRole('button', { name: 'Email brief snippet', exact: true }).click();
  for (const tab of ['triage', 'brief', 'questions']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const overlaps = await page.locator('button, input, textarea').evaluateAll(elements => {
      const boxes = elements.filter(el => el.getClientRects().length).map(el => ({ label: el.textContent || el.getAttribute('aria-label') || el.tagName, box: el.getBoundingClientRect() }));
      return boxes.flatMap((a, i) => boxes.slice(i + 1).filter(b => Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 1 && Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 1).map(b => [a.label, b.label]));
    });
    expect(overlaps).toEqual([]);
    const violations = (await new AxeBuilder({ page }).analyze()).violations.filter(v => ['serious', 'critical'].includes(v.impact!));
    expect(violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
  }
});

test('keyboard reaches controls with visible focus', async ({ page }) => {
  await page.getByRole('button', { name: 'Vague one-line DM', exact: true }).click();
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    const focused = page.locator(':focus');
    if (await focused.count() && await focused.evaluate(el => el.tagName === 'BUTTON')) {
      seen.add((await focused.textContent())!.trim());
      expect(await focused.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');
    }
  }
  for (const label of ['Vague one-line DM', 'Build brief', 'triage', 'brief', 'questions']) expect(seen.has(label)).toBe(true);
  expect([...seen].some(s => s.includes('Confirmed'))).toBe(true);
  await page.getByRole('button', { name: 'questions', exact: true }).click();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Copy all as message' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'copy', exact: true }).first()).toBeFocused();
});

test('downloads unconfirmed edits and captures synthetic screenshots', async ({ page }) => {
  await page.getByRole('button', { name: 'Vague one-line DM', exact: true }).click();
  await page.locator('li button').filter({ hasText: 'Confirmed' }).first().click();
  await expect(page.locator('[data-hl="quote"]')).toBeInViewport();
  await page.screenshot({ path: 'docs/screenshots/triage-pinned.png', fullPage: true });
  await page.getByRole('button', { name: 'Email brief snippet', exact: true }).click();
  await page.getByRole('button', { name: 'brief', exact: true }).click();
  await page.screenshot({ path: 'docs/screenshots/brief.png', fullPage: true });
  await page.locator('input[placeholder="To be confirmed…"]').first().fill('Unverified draft');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download brief (.md)' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('briefready-brief.md');
  const stream = await download.createReadStream();
  let markdown = '';
  for await (const chunk of stream!) markdown += chunk.toString();
  expect(markdown).toContain('User draft (unconfirmed): Unverified draft');
  expect(markdown).toContain('## Ranked questions');
  expect(markdown).toContain('## Ready-to-send client message');
  await page.getByRole('button', { name: 'Self-contradicting email', exact: true }).click();
  await page.getByRole('button', { name: 'questions', exact: true }).click();
  await page.screenshot({ path: 'docs/screenshots/questions.png', fullPage: true });
});
