import { expect, test } from '@playwright/test';
import { enterDemoMode } from '../helpers/e2eAuth';

test.describe('Scan intake, deals, and weekly intelligence', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 240;
      const context = canvas.getContext('2d');
      if (context) {
        context.fillStyle = '#111827';
        context.fillRect(0, 0, 320, 240);
        context.fillStyle = '#c8f542';
        context.fillRect(36, 28, 248, 184);
      }
      const stream = canvas.captureStream(8);
      const devices = navigator.mediaDevices;
      if (devices) {
        devices.getUserMedia = async () => stream;
      } else {
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: { getUserMedia: async () => stream },
        });
      }
    });
    await enterDemoMode(page);
  });

  test('matches a mocked camera frame and files the picked card', async ({ page }) => {
    await page.goto('/#/scan-intake');
    await expect(page.getByRole('heading', { name: /scan/i })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/not a live vision model/i)).toBeVisible();

    await page.getByRole('button', { name: 'Open camera' }).click();
    await page.getByRole('button', { name: 'Capture card' }).click();
    const candidates = page.getByRole('list', { name: 'Catalog candidates' });
    await expect(candidates).toBeVisible({ timeout: 10_000 });
    await candidates.getByRole('button').first().click();

    await page.getByLabel('Purchase price').fill('125');
    await page.getByRole('button', { name: 'Add to collection' }).click();
    const filed = page.getByText(/Added .+ to the collection\./);
    await expect(filed).toBeVisible();

    const player = (await page.getByRole('heading', { level: 2 }).first().textContent()) ?? '';
    expect(player.trim().length).toBeGreaterThan(1);
    await page.goto('/#/collection');
    await page.getByPlaceholder(/query collection players/i).fill(player.trim());
    await expect(page.getByRole('heading', { level: 3, name: player.trim() }).first()).toBeVisible({
      timeout: 15_000,
    });
  });

  test('looks up a demo PSA cert and labels the mock', async ({ page }) => {
    await page.goto('/#/scan-intake');
    await page.getByRole('tab', { name: 'Cert' }).click();
    await page.getByLabel('Cert number').fill('12345678');
    await page.getByRole('button', { name: 'Look up cert' }).click();
    await expect(page.getByRole('region', { name: 'Cert lookup' }).getByText(/not a live PSA/i)).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Shohei Ohtani' })).toBeVisible();
  });

  test('filters the deals feed and opens the weekly report', async ({ page }) => {
    await page.goto('/#/deals');
    await expect(page.getByRole('heading', { name: /deals/i })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/not a live marketplace/i).first()).toBeVisible();
    await expect(page.getByText(/flag is off/i)).toBeVisible();
    await page.getByRole('textbox', { name: 'Player', exact: true }).fill('Tatum');
    await expect(page.getByRole('heading', { level: 2, name: 'Jayson Tatum' })).toBeVisible();
    await page.getByRole('button', { name: 'Save to watchlist' }).click();
    await expect(page.getByText(/shopping list/i)).toBeVisible();

    await page.goto('/#/weekly-intelligence');
    await expect(page.getByRole('heading', { name: /weekly/i })).toBeVisible();
    await expect(page.getByText(/not a live week/i)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Top deals' })).toContainText(/% under comps/i);

    await page.goto('/#/alerts');
    const center = page.getByRole('region', { name: 'Alerts center' });
    await expect(center).toBeVisible({ timeout: 20_000 });
    await expect(center.getByText(/owner-held VAPID/i)).toBeVisible();
    await center.getByRole('button', { name: 'Deliver alerts' }).click();
    await expect(center.getByRole('status')).toContainText(/owner-held VAPID keys|quiet hours/i);
  });
});
