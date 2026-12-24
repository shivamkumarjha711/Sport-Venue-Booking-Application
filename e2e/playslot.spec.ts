import { randomUUID } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';

const run = randomUUID().slice(0, 8);
const venue = `Playwright Court ${run}`;
const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@example.test';
const adminPassword = process.env.SEED_ADMIN_PASSWORD;
const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('admin creates a venue and slot, customer books and cancels it', async ({ page, browser }) => {
  if (!adminPassword) throw new Error('Set SEED_ADMIN_PASSWORD to the test database administrator password.');
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await login(admin, adminEmail, adminPassword);
  await expect(admin.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  if (process.env.CAPTURE_SCREENSHOTS) await admin.screenshot({ path: 'docs/screenshots/admin.png', fullPage: true, animations: 'disabled' });
  await admin.getByRole('navigation', { name: 'Admin pages' }).getByRole('link', { name: 'Venues' }).click();
  await admin.getByRole('link', { name: 'Add venue' }).click();
  await admin.getByLabel('Venue name').fill(venue);
  await admin.getByRole('combobox', { name: 'Sport', exact: true }).selectOption({ label: 'Tennis' });
  await admin.getByLabel('Location', { exact: true }).fill('Indiranagar');
  await admin.getByLabel('Address', { exact: true }).fill('44 Play Road, Bengaluru');
  await admin.getByLabel('Hourly rate').fill('750');
  await admin.getByLabel('Timezone').fill('UTC');
  await admin.getByLabel('Description').fill('Tournament-grade surface with a shaded waiting area.');
  await admin.getByLabel('Image URLs').fill('/images/tennis.jpg');
  await admin.getByRole('button', { name: 'Create venue' }).click();
  await expect(admin).toHaveURL(/\/admin\/venues$/);
  await admin.getByLabel('Search venues').fill(venue);
  await admin.getByRole('button', { name: 'Search', exact: true }).click();
  await admin.getByRole('row').filter({ hasText: venue }).getByRole('link', { name: 'Slots' }).click();
  await admin.getByLabel('First date').fill(date);
  await admin.getByRole('button', { name: 'Add slot' }).click();
  await admin.getByLabel('Start time').fill(date + 'T09:00');
  await admin.getByLabel('End time').fill(date + 'T10:00');
  await admin.getByRole('button', { name: 'Create slot' }).click();
  await expect(admin.getByText('1 slot created.')).toBeVisible();
  await adminContext.close();

  await page.goto('/venues');
  await page.getByLabel('Search venues').fill(venue);
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await page.getByRole('heading', { name: venue }).getByRole('link').click();
  await page.getByLabel('Booking date').fill(date);
  await page.locator('.slot-tile').filter({ hasText: 'available' }).click();
  await page.getByRole('link', { name: 'Book now' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill('Playwright Customer');
  await page.getByLabel('Email address').fill(`customer-${run}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill('Test-only customer password 482!');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Review your booking' })).toBeVisible();
  await page.getByLabel('Phone number').fill('+91 90000 55555');
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByRole('heading', { name: 'You’re booked!' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'You’re booked!' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByLabel('Cancellation reason').fill('Change of plans');
  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.getByText('Change of plans', { exact: true })).toBeVisible();
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
});

test('mobile home avoids overflow and navigates to sport results', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Find your game/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Badminton Indoor courts/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (process.env.CAPTURE_SCREENSHOTS) await page.screenshot({ path: 'docs/screenshots/mobile.png', fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await page.getByRole('link', { name: /Badminton Indoor courts/ }).click();
  await expect(page.getByRole('heading', { name: 'Explore venues', exact: true })).toBeVisible();
  await expect(page.getByText(/venues found/)).toBeVisible();
});

test('desktop home loads its hero and real venue cards', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.venue-card').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /Find your game/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  if (process.env.CAPTURE_SCREENSHOTS) await page.screenshot({ path: 'docs/screenshots/home.png', fullPage: true, animations: 'disabled' });
});
