import { test, expect } from '@playwright/test';

const ADMIN_EMAIL = 'admin@library.edu';
const ADMIN_PASS = 'LibraryAdmin@2026';

const NAV_SECTIONS = [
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

test('Admin login and full module navigation load with zero errors', async ({ page }) => {
  const consoleErrors: string[] = [];
  const failedApi: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon')) {
      failedApi.push(`${res.status()} ${res.request().method()} ${res.url()}`);
    }
  });

  await page.goto('/');

  await page.locator('input[type="email"], input[name="email"]').first().fill(ADMIN_EMAIL);
  await page.locator('input[type="password"]').first().fill(ADMIN_PASS);
  await page.locator('button[type="submit"]').first().click();

  await expect(page.getByText(/Good morning|Dashboard|System Administrator/i).first()).toBeVisible({
    timeout: 15_000,
  });

  const sidebar = page.getByRole('complementary');
  const pinButton = sidebar.getByRole('button', { name: /pin sidebar/i });
  if (await pinButton.isVisible()) {
    await pinButton.click();
  }

  const nav = sidebar.getByRole('navigation', { name: 'Primary' });

  for (const section of NAV_SECTIONS) {
    const navLink = nav
      .getByRole('link', { name: new RegExp(section, 'i') })
      .or(nav.getByRole('button', { name: new RegExp(section, 'i') }))
      .first();

    await expect(navLink).toBeVisible({ timeout: 5_000 });
    await navLink.click();
    await expect(page.getByRole('heading', { name: new RegExp(section, 'i') }).first()).toBeVisible({
      timeout: 10_000,
    });
  }

  expect(failedApi).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
