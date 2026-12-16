import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// The UI renders findings as [data-testid="finding-field"] rows inside the
// analyze view; each confirmed field shows its quote as its value, and the
// original message pane highlights vague terms ([data-hl="vague"]) and the
// pinned quote ([data-hl="quote"]).
function field(page: import('@playwright/test').Page, hasText: string) {
  return page.locator('[data-testid="finding-field"]', { hasText }).first();
}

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

  // LLM mode: the provider toggle, not a visitor-supplied key.
  await page.getByRole('button', { name: 'LLM API' }).click();
  await expect(page.getByLabel('LLM API key')).toHaveCount(0);
  await page.locator('#intake').fill(input);
  await page.getByRole('button', { name: 'Build brief' }).click();
  await expect(field(page, 'a website')).toBeVisible();

  // Switch back to Sample: bundled example still works and makes no API call.
  await page.getByRole('button', { name: 'Email brief snippet' }).click();
  await expect(field(page, 'need a landing page')).toBeVisible();
  expect(requests).toBe(1);
});

for (const width of [1280, 375]) test('samples, pins quotes, flags vague terms at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  for (const [name, quote] of [
    ['Vague one-line DM', 'website'],
    ['Email brief snippet', 'need a landing page'],
    ['Self-contradicting email', '12+ pages including blogs, a shop, and a booking system'],
  ] as const) {
    await page.getByRole('button', { name: name }).click();
    await expect(page.getByRole('heading', { name: 'Original message' })).toBeVisible();
    // Pin the confirmed quote; the source pane should highlight it.
    await field(page, quote).getByRole('button', { name: 'pin' }).click();
    await expect(page.locator('[data-hl="quote"]').first()).toBeInViewport();
    await expect(page.locator('[data-hl="quote"]').first()).not.toHaveText('');
  }
  // Vague terms carry an explanatory tooltip.
  await page.getByRole('button', { name: 'Vague one-line DM' }).click();
  await expect(page.locator('[data-hl="vague"]').first()).toHaveAttribute('title', /.+/);
});

test('client follow-up consolidates a bundled reply into the thread', async ({ page }) => {
  await page.getByRole('button', { name: 'Email brief snippet' }).click();
  await expect(field(page, 'need a landing page')).toBeVisible();

  // A bundled offline reply is offered as a one-click chip.
  await page.getByRole('button', { name: 'Firm budget + add blog' }).click();
  await expect(page.getByText('thread · 2')).toBeVisible();
  // Reconciliation surfaced a newly-added finding from the reply (the chip).
  await expect(page.getByText('+1 new finding')).toBeVisible();
});

test('clipboard success and manual fallback', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Vague one-line DM' }).click();
  await page.getByRole('button', { name: 'Copy all' }).click();
  const message = await page.locator('pre').first().textContent();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(message?.trim());

  // The button briefly shows "Copied ✓"; wait for it to read "Copy all" again.
  await page.getByRole('button', { name: 'Copy all' }).waitFor();
  // Break the clipboard; the app should fall back to a manual prompt. The click
  // opens a synchronous modal, so start the wait and store the click first.
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('blocked'); }; });
  const dialog = page.waitForEvent('dialog');
  const click = page.getByRole('button', { name: 'Copy all' }).click();
  const prompt = await dialog;
  expect(prompt.type()).toBe('prompt');
  expect(prompt.message()).toBe('Copy manually:');
  expect(prompt.defaultValue()).not.toBe('');
  await prompt.dismiss();
  await click;
});

for (const width of [375, 768, 1280]) test('no horizontal overflow and no serious axe violations at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.getByRole('button', { name: 'Email brief snippet' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const violations = (await new AxeBuilder({ page }).analyze()).violations.filter(v => ['serious', 'critical'].includes(v.impact!));
  expect(violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([]);
});

test('keyboard reaches primary controls with visible focus', async ({ page }) => {
  await page.getByRole('button', { name: 'Vague one-line DM' }).click();
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  const seen = new Set<string>();
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press('Tab');
    const focused = page.locator(':focus');
    if (await focused.count() && await focused.evaluate((el) => el.tagName === 'BUTTON')) {
      const label = (await focused.textContent() ?? '').trim();
      seen.add(label);
      expect(await focused.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
    }
  }
  // The primary action and at least one inline field action are reachable.
  expect(seen.has('Build brief')).toBe(true);
  expect([...seen].some((s) => /confirm|dismiss|pin|copy/i.test(s))).toBe(true);
});

test('downloads the brief as markdown and captures screenshots', async ({ page }) => {
  await page.getByRole('button', { name: 'Vague one-line DM' }).click();
  await field(page, 'website').getByRole('button', { name: 'pin' }).click();
  await expect(page.locator('[data-hl="quote"]').first()).toBeInViewport();
  await page.screenshot({ path: 'docs/screenshots/triage-round3.png', fullPage: true });

  await page.getByRole('button', { name: 'Email brief snippet' }).click();
  await page.screenshot({ path: 'docs/screenshots/brief-round3.png', fullPage: true });

  // The blob download registers as an event; start the wait and store the
  // click before resolving, then await both.
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download .md' }).click();
  const dl = await download;
  expect(dl.suggestedFilename()).toBe('briefready-brief.md');
  const stream = await dl.createReadStream();
  let markdown = '';
  for await (const chunk of stream!) markdown += chunk.toString();
  expect(markdown).toContain('## Ranked questions');
  expect(markdown).toContain('## Ready-to-send client message');

  await page.getByRole('button', { name: 'Self-contradicting email' }).click();
  await page.screenshot({ path: 'docs/screenshots/questions-round3.png', fullPage: true });
});
