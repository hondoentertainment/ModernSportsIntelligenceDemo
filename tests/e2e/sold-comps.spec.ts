import { expect, test } from '@playwright/test';
import { enterDemoMode } from '../helpers/e2eAuth';

test('sales a collector pastes price the card and survive a reload', async ({ page }) => {
  await enterDemoMode(page);
  await page.goto('/#/collection');
  const open = page.getByRole('button', { name: /^Enter sold comps for/ }).first();
  await open.click();

  const dialog = page.getByRole('dialog', { name: 'Your sold comps' });
  await dialog.getByText('Paste several sales').click();
  const day = await page.evaluate(() => {
    const now = new Date();
    return `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()}`;
  });
  await dialog
    .getByLabel(/One sale per line/)
    .fill([`${day}, 7001, eBay`, `${day}, 7003, Goldin`, `${day}, 7002, eBay`].join('\n'));
  await dialog.getByRole('button', { name: 'Add pasted sales' }).click();
  await expect(dialog.getByText('Median $7,002 from 3 sales')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save sales' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText('Your comps', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Your comps', { exact: true })).toBeVisible();
  await expect(page.getByText('$7,002', { exact: true }).first()).toBeVisible();
});

test('rows in a large collection do not cover each other', async ({ page }) => {
  await enterDemoMode(page);
  await page.goto('/#/collection');
  await expect(page.getByRole('button', { name: /^Enter sold comps for/ }).first()).toBeVisible();
  const rows = page.locator('[data-index]');
  expect(await rows.count()).toBeGreaterThan(1);
  await expect
    .poll(async () => {
      const first = await rows.nth(0).boundingBox();
      const second = await rows.nth(1).boundingBox();
      return first && second ? second.y - (first.y + first.height) : -1;
    })
    .toBeGreaterThanOrEqual(0);
});
