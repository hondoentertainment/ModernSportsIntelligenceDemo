import { expect, test } from '@playwright/test';
import { enterDemoMode } from '../helpers/e2eAuth';

test.describe('Decision support smoke', () => {
  test('analyst cites comps and the sell desk copies a listing', async ({ page }) => {
    await enterDemoMode(page);

    await page.goto('/#/analyst');
    await expect(page.getByRole('heading', { name: /ask the analyst/i })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/not financial advice/i).first()).toBeVisible();
    await expect(page.getByRole('status', { name: /demo/i }).first()).toBeVisible();
    await page.getByLabel('Question').fill('Should I sell my Wemby PSA 10?');
    await page.getByRole('button', { name: /^ask$/i }).click();
    const answer = page.getByTestId('analyst-answer');
    await expect(answer).toContainText(/victor wembanyama/i);
    await expect(answer).toContainText(/confidence/i);
    await expect(answer).toContainText(/pop/i);
    await expect(answer).toContainText(/liquidity/i);
    await expect(answer.getByRole('link', { name: /indexes/i })).toBeVisible();
    await expect(answer.getByRole('link').first()).toBeVisible();
    await expect(page.getByRole('region', { name: /outlook bands/i }).first()).toBeVisible();
    await expect(page.getByText(/not a recommendation to buy or sell/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^buy$/i })).toHaveCount(0);
    await expect(page.getByText(/live market movers parity|card ladder parity/i)).toHaveCount(0);

    await page.goto('/#/sell?card=idx-wemby');
    await expect(page.getByRole('heading', { name: /sell desk/i })).toBeVisible();
    await expect(page.getByText(/not financial advice/i).first()).toBeVisible();
    await expect(page.getByRole('region', { name: /list price/i })).toContainText(/suggested list/i);
    await expect(page.getByRole('region', { name: /list price/i })).toContainText(/floor/i);
    await expect(page.getByRole('region', { name: /fee-aware net/i })).toContainText(/eBay/i);
    await expect(page.getByRole('region', { name: /fee-aware net/i })).toContainText(/consignment/i);
    await expect(page.getByRole('region', { name: /fee-aware net/i })).toContainText(/card show/i);
    await expect(page.getByRole('button', { name: /copy listing title/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /copy listing description/i })).toBeVisible();
    await expect(page.getByText(/nothing is posted/i).first()).toBeVisible();

    await page.goto('/#/collection');
    await page.getByPlaceholder(/query collection players/i).fill('Riley Greene');
    await expect(page.getByRole('link', { name: /ask the analyst/i }).first()).toBeVisible({ timeout: 20_000 });
  });
});
