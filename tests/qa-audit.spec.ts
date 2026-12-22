import { test, expect } from '@playwright/test';

const BASE_URL = 'http://localhost:5173';
const ADMIN_EMAIL = 'admin@library.edu';
const ADMIN_PASS = 'LibraryAdmin@2026';

const SKIP_BUTTON_REGEX = /(logout|sign out|delete|remove|deactivate|reject|cancel reservation|clear)/i;

test('Interactive Button & Logic Audit Across Admin Routes', async ({ page }) => {
  test.setTimeout(120_000);

  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(`[${page.url()}] ${msg.text()}`);
    }
  });

  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon')) {
      failedRequests.push(`[${res.status()}] ${res.request().method()} ${res.url()}`);
    }
  });

  await page.goto(BASE_URL);
  const emailInput = page.locator('input[type="email"], input[name="email"]').first();
  const passInput = page.locator('input[type="password"]').first();

  await emailInput.fill('');
  await emailInput.fill(ADMIN_EMAIL);
  await passInput.fill('');
  await passInput.fill(ADMIN_PASS);

  await page.locator('button[type="submit"]').first().click();
  await page.waitForLoadState('networkidle');

  const navLabels = [
    'Dashboard',
    'Books',
    'Reports',
    'Lab Manual',
    'Members',
    'Issue & Return',
    'Reservations',
    'Fines',
    'Overdue Books',
    'Notifications',
    'Settings',
    'Audit Logs',
  ];

  for (const label of navLabels) {
    const navItem = page.locator('aside button, aside a, nav button, nav a').filter({ hasText: label }).first();
    if (!(await navItem.isVisible())) {
      console.log(`⏭️ Sidebar item "${label}" not visible`);
      continue;
    }

    await navItem.click();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);

    // Snapshot initial button labels on this page before clicking anything
    const initialButtons = page.locator('main button:visible');
    const count = await initialButtons.count();
    const buttonMeta: { index: number; text: string }[] = [];

    for (let i = 0; i < count; i++) {
      const btn = initialButtons.nth(i);
      const rawText = await btn.innerText({ timeout: 1000 }).catch(() => '');
      const aria = await btn.getAttribute('aria-label', { timeout: 1000 }).catch(() => '');
      const text = (rawText || aria || `button#${i}`).replace(/\s+/g, ' ').trim();
      buttonMeta.push({ index: i, text });
    }

    console.log(`\n📌 ${label} (${count} buttons): [${buttonMeta.map((b) => b.text).join(', ')}]`);

    // Cap clicks per page to 15 so huge tables (like Members) finish fast
    for (const item of buttonMeta.slice(0, 15)) {
      if (SKIP_BUTTON_REGEX.test(item.text)) continue;

      const btn = page.locator('main button:visible').nth(item.index);
      if (!(await btn.isVisible().catch(() => false)) || !(await btn.isEnabled().catch(() => false))) {
        continue;
      }

      try {
        await btn.click({ timeout: 1500 });
        await page.waitForTimeout(200);

        // Close any modal/dialog if opened
        const closeBtn = page.locator('[role="dialog"] button').filter({ hasText: /close|cancel|×/i }).first();
        if (await closeBtn.isVisible().catch(() => false)) {
          await closeBtn.click({ timeout: 1000 }).catch(() => {});
          await page.waitForTimeout(150);
        } else {
          await page.keyboard.press('Escape').catch(() => {});
        }

        // If clicking a Quick Action navigated away from the current page, return to it
        const currentNav = page.locator('aside button, aside a, nav button, nav a').filter({ hasText: label }).first();
        if (await currentNav.isVisible().catch(() => false)) {
          await currentNav.click({ timeout: 1500 }).catch(() => {});
          await page.waitForTimeout(200);
        }
      } catch (err) {
        console.log(`⚠️ Click issue on "${label}" -> "${item.text}": ${(err as Error).message.split('\n')[0]}`);
      }
    }
  }

  console.log('\n--- Console Errors ---', consoleErrors);
  console.log('--- Failed Network Requests (4xx/5xx) ---', failedRequests);

  expect(failedRequests).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
