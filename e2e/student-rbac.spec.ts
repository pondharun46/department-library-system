import { test, expect } from '@playwright/test';

const STUDENT_EMAIL = process.env.STUDENT_EMAIL ?? '';
const STUDENT_PASS = process.env.STUDENT_PASS ?? '';

const ADMIN_ONLY_NAV = [
  'Members',
  'Issue & Return',
  'Fines',
  'Overdue Books',
  'Settings',
  'Audit Logs',
];

test('Student login restricts admin-only routes and sidebar controls (M1-08)', async ({ page }) => {
  test.skip(
    !STUDENT_EMAIL || !STUDENT_PASS,
    'Set $env:STUDENT_EMAIL and $env:STUDENT_PASS before running the student RBAC check.'
  );

  const consoleErrors: string[] = [];
  const failedResponses: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon')) {
      failedResponses.push(`${res.status()} ${res.request().method()} ${res.url()}`);
    }
  });

  await page.goto('/');

  await page.getByLabel(/email address/i).fill(STUDENT_EMAIL);
  await page.getByLabel(/^password$/i).fill(STUDENT_PASS);
  await page.getByRole('button', { name: /^sign in$/i }).click();

  await expect(page.getByRole('button', { name: /^sign in$/i })).toBeHidden({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: /dashboard|my loans|books/i }).first()).toBeVisible();

  for (const adminSection of ADMIN_ONLY_NAV) {
    const adminLink = page
      .getByRole('link', { name: new RegExp(`^${adminSection}$`, 'i') })
      .or(page.getByRole('button', { name: new RegExp(`^${adminSection}$`, 'i') }));

    await expect(adminLink).toHaveCount(0);
  }

  const booksLink = page
    .getByRole('link', { name: /^books$/i })
    .or(page.getByRole('button', { name: /^books$/i }))
    .first();

  if ((await booksLink.count()) > 0) {
    await booksLink.click();
    await expect(page.getByRole('button', { name: /add book|new book|delete/i })).toHaveCount(0);
  }

  await page.goto('/audit-logs');
  await expect(page.getByRole('heading', { name: /^audit logs$/i })).toHaveCount(0);

  expect(failedResponses, `Failed HTTP responses:\n${failedResponses.join('\n')}`).toEqual([]);
  expect(consoleErrors, `Console errors:\n${consoleErrors.join('\n')}`).toEqual([]);
});
