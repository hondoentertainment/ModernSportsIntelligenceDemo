import { expect, test } from '@playwright/test';
import { enterDemoMode } from '../helpers/e2eAuth';

test.describe('Field companion and grading tracker', () => {
  test.beforeEach(async ({ page }) => {
    await enterDemoMode(page);
  });

  test('prices a cert, opens the shopping list, and recaps the show', async ({ page }) => {
    await page.goto('/#/card-show-mode');
    const floor = page.getByRole('region', { name: 'Floor companion' });
    await expect(page.getByRole('heading', { name: /card show field mode/i })).toBeVisible();
    await expect(floor.getByRole('heading', { name: /floor companion/i })).toBeVisible();
    await expect(floor.getByLabel(/photograph the card/i)).toBeVisible();

    await floor.getByLabel(/cert number/i).fill('12345678');
    await floor.getByRole('button', { name: /look up cert/i }).click();
    await expect(floor.getByText('Shohei Ohtani')).toBeVisible();
    await expect(floor.getByText(/confidence [1-5] of 5/i)).toBeVisible();
    await expect(floor.locator('dt', { hasText: 'Walk-away' })).toBeVisible();

    await floor.getByLabel(/table ask/i).fill('1000');
    await floor.getByRole('button', { name: /save to recap/i }).click();
    await expect(floor.getByRole('heading', { name: /end of show/i })).toBeVisible();
    await expect(floor.getByText('Shohei Ohtani')).toBeVisible();

    await floor.getByRole('tab', { name: 'List' }).click();
    await expect(floor.getByRole('heading', { name: /deals shopping list/i })).toBeVisible();
    await expect(floor.getByText('NYC Monthly Card Meetup')).toBeVisible();
  });

  test('marks a grading return on the demo book', async ({ page }) => {
    await page.goto('/#/grading');
    await expect(page.getByRole('heading', { name: /grading tracker/i })).toBeVisible();
    await expect(page.locator('#main-content').getByRole('status').filter({ hasText: /^demo$/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Julio Rodriguez' })).toBeVisible();
    await expect(page.getByRole('option', { name: /julio rodriguez/i }).first()).toBeAttached();
    await page.getByRole('button', { name: /mark julio rodriguez returned/i }).click();
    await page.getByLabel(/returned grade/i).selectOption('9');
    await page.getByLabel(/^cert number$/i).fill('11223344');
    await page.getByRole('button', { name: /save return/i }).click();
    await expect(page.getByText(/returned 9/i)).toBeVisible();
    await expect(page.getByText(/book grade is updated/i)).toBeVisible();
  });

  test('serves the show list from the service worker while offline', async ({ page, context }) => {
    await page.goto('/#/card-show-mode');
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, { timeout: 20_000 });

    await context.setOffline(true);
    await page.reload();
    const floor = page.getByRole('region', { name: 'Floor companion' });
    await expect(floor.getByRole('heading', { name: /floor companion/i })).toBeVisible({ timeout: 20_000 });
    await floor.getByRole('tab', { name: 'List' }).click();
    await expect(floor.getByText('NYC Monthly Card Meetup')).toBeVisible();
    await expect(floor.getByText('Riley Greene')).toBeVisible();
    await context.setOffline(false);
  });
});
