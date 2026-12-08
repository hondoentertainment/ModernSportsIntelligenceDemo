import { expect, test } from '@playwright/test';
import { enterDemoMode } from '../helpers/e2eAuth';

test.describe('Growth', () => {
  test('a hash bookmark lands on the clean path', async ({ page }) => {
    await page.goto('/#/login');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: /demo|enter demo mode/i })).toBeVisible();
  });

  test('logged-out home explains the demo and keeps a waitlist address on the device', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /modern sports intelligence/i })).toBeVisible();
    await expect(page.getByText(/does not connect to market movers, card ladder, or sports card investor/i)).toBeVisible();
    await expect(page.getByRole('status').first()).toContainText(/demo/i);
    await page.getByLabel('Email').fill('fan@example.com');
    await page.getByRole('button', { name: /join the waitlist/i }).click();
    await expect(page.getByRole('status').last()).toContainText(/does not send email/i);
    await expect(page.getByText(/this device/i)).toBeVisible();
  });

  test('the first-run tour can be skipped and stays skipped on this device', async ({ page }) => {
    await enterDemoMode(page);
    await page.evaluate(() => localStorage.removeItem('msi-guided-tour-completed'));
    await page.reload();
    const tour = page.getByRole('dialog', { name: /scan/i });
    await expect(tour).toBeVisible({ timeout: 10_000 });
    await expect(tour.getByText(/seeded demo data/i)).toBeVisible();
    await tour.getByRole('button', { name: 'Skip tour', exact: true }).click();
    await expect(tour).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('dialog', { name: /scan/i })).toHaveCount(0);
  });
});
