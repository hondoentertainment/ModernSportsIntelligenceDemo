import { expect, test } from '@playwright/test';
import { enterDemoMode } from '../helpers/e2eAuth';

test.describe('Want list alerts', () => {
  test.use({ permissions: ['notifications'] });

  test('records a demo hit and turns on a local notification only after a tap', async ({ page }) => {
    await enterDemoMode(page);
    await page.evaluate(() => {
      localStorage.setItem('msi-guided-tour-completed', JSON.stringify('true'));
    });
    await page.goto('/#/want-list');
    await expect(page.getByRole('heading', { name: /^want list$/i })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/demo tape/i).first()).toBeVisible();

    await page.getByRole('textbox', { name: 'Player', exact: true }).fill('Victor Wembanyama');
    await page.getByRole('textbox', { name: 'Max price', exact: true }).fill('1200');
    await page.getByRole('textbox', { name: 'Grade', exact: true }).fill('PSA 10');
    await page.getByRole('button', { name: /save want/i }).click();

    const hits = page.getByTestId('want-hits');
    await expect(hits).toContainText(/demo deal/i);
    await expect(hits).toContainText(/at or under your/i);
    await expect(page.getByText(/parity/i)).toHaveCount(0);

    await page.getByRole('button', { name: /turn on alerts on this device/i }).click();
    await expect(page.getByText(/on for this device/i)).toBeVisible();
  });
});
