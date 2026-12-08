import { expect, test } from '@playwright/test';

async function enterDemoMode(page: import('@playwright/test').Page) {
    await page.context().clearCookies();
    await page.goto('/#/login');
    await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
    });
    await page.reload();
    await page.goto('/#/login');
    const demoButton = page.getByRole('button', { name: /demo|enter demo mode/i });
    await expect(demoButton).toBeVisible({ timeout: 10000 });
    await demoButton.click();
    await expect(page).toHaveURL(/#\/?$/, { timeout: 15000 });
}

test.describe('Release smoke coverage', () => {
    test.beforeEach(async ({ page }) => {
        await enterDemoMode(page);
    });

    test('billing or settings surface shows subscription or account copy', async ({ page }) => {
        await page.goto('/#/settings');
        await expect(page.getByText(/subscription & billing|public profile|collector identity/i).first()).toBeVisible({
            timeout: 10000,
        });
    });

    test('core navigation routes render expected surfaces', async ({ page }) => {
        await page.goto('/#/collection');
        await expect(page.getByText(/asset repository|collection/i).first()).toBeVisible();

        await page.goto('/#/deep-search');
        await expect(page.getByText(/deep intelligence|search alpha/i).first()).toBeVisible();

        await page.goto('/#/billing');
        await expect(page.getByText(/subscription & billing|available plans/i).first()).toBeVisible();

        await page.goto('/#/settings');
        await expect(page.getByText(/subscription & billing|public profile|collector identity/i).first()).toBeVisible();
    });

    test('public portfolio route resolves cleanly', async ({ page }) => {
        await page.goto('/#/p/demo_user');
        // Accept: portfolio content, not found, or load error (with Retry)
        await expect(
            page.getByText(/portfolio not found|portfolio value|@demo_user|could not load portfolio|retry|return to base/i).first()
        ).toBeVisible({ timeout: 10000 });
    });

    test('demo session stays clear of error toasts and a stuck loading label', async ({ page }) => {
        const sync = page.getByTestId('header-sync-status');
        await expect(sync).toHaveAccessibleName('Demo data on this device', { timeout: 15_000 });
        await expect(sync).toHaveText(/demo/i);
        await expect(sync).not.toHaveText(/loading/i);

        await expect(page.getByText(/the committee is offline/i).first()).toBeVisible({ timeout: 20_000 });
        await expect(page.getByTestId('demo-pricing-notice')).toContainText(/demo data/i);
        await expect(page.getByTestId('demo-pricing-health')).toContainText(/demo data/i);
        await expect(page.getByTestId('demo-pricing-health')).not.toContainText(/degraded/i);
        await expect(page.getByText(/failed to convene|sentiment analysis unavailable|pricing truth degraded/i)).toHaveCount(0);
        await expect(page.locator('div.fixed.bottom-4.right-4')).toHaveCount(0);
    });

    test('collection cards open seeded price history', async ({ page }) => {
        await page.evaluate(() => {
            localStorage.setItem('msi-guided-tour-completed', JSON.stringify('true'));
        });
        await page.goto('/#/collection');
        await page.getByPlaceholder(/query collection players/i).fill('Riley Greene');
        const history = page.getByRole('button', { name: 'Price History' });
        await expect(history.first()).toBeVisible({ timeout: 20_000 });
        await history.first().click();
        await expect(page.getByRole('heading', { name: 'Price History' })).toBeVisible({ timeout: 15_000 });
        await expect(page.getByTestId('price-history-demo-label')).toContainText(/demo data/i);
        await expect(page.getByTestId('price-history-demo-label')).toContainText(/seeded price history/i);
    });

    test('pricing trust routes stay on the demo tape', async ({ page }) => {
        await page.evaluate(() => {
            localStorage.setItem('msi-guided-tour-completed', JSON.stringify('true'));
        });

        await page.goto('/#/how-we-price');
        await expect(page.getByRole('heading', { name: /how we price/i })).toBeVisible({ timeout: 15_000 });
        await expect(page.getByRole('heading', { name: /comp review/i })).toBeVisible();
        await expect(page.getByText(/wrong parallel/i)).toBeVisible();
        await expect(page.getByText(/demo_synthetic/i).first()).toBeVisible();
        await expect(page.getByText(/not configured/i).first()).toBeVisible();
        await expect(page.getByRole('status', { name: /^live$/i })).toHaveCount(0);

        await page.goto('/#/indexes');
        await expect(page.getByRole('heading', { name: /^indexes$/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /nba rookies/i })).toBeVisible();
        await expect(page.getByTestId('set-indexes')).toBeVisible();
        await expect(page.getByRole('heading', { name: /2023 prizm/i })).toBeVisible();
        await expect(page.getByTestId('featured-player-indexes')).toContainText(/wemby/i);
        await expect(page.getByText(/not in the catalog/i)).toBeVisible();
        await page.getByRole('tab', { name: /ratio desk/i }).click();
        await expect(page.getByTestId('ratio-desk')).toBeVisible();
        await expect(page.getByText(/^median$/i).first()).toBeVisible();
        await expect(page.getByText(/not live psa/i)).toBeVisible();

        await page.goto('/#/market-pulse');
        await expect(page.getByRole('heading', { name: /market pulse/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /breadth/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /volume/i })).toBeVisible();
        await expect(page.getByTestId('demo-hot-list')).toBeVisible();
        await expect(page.getByText(/not the Sports Card Investor Hot List/i)).toBeVisible();

        await page.goto('/#/cards');
        await expect(page.getByRole('heading', { name: /card prices/i })).toBeVisible();
        await expect(page.getByRole('status', { name: /showing/i })).toBeVisible();
        await expect(page.getByRole('link', { name: /riley greene 2019/i })).toBeVisible();
        await page.getByLabel('Sport').selectOption('Football');
        await expect(page.getByRole('link', { name: /riley greene/i })).toHaveCount(0);
        await expect(page.getByRole('link', { name: /jayden daniels/i })).toBeVisible();

        await page.goto('/#/cards/11');
        await expect(page.getByRole('heading', { name: /riley greene/i })).toBeVisible();
        await expect(page.getByRole('status', { name: /demo/i }).first()).toBeVisible();
        await expect(page.getByRole('region', { name: /sold-comp chart/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /other grades/i })).toBeVisible();
        await expect(page.getByText(/pop count/i)).toBeVisible();
        await expect(page.getByText(/pop higher/i)).toBeVisible();
        await expect(page.getByText(/total pop/i)).toBeVisible();
        await expect(page.getByRole('heading', { name: /liquidity/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /grading roi/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /confidence/i })).toBeVisible();
        await expect(page.getByText(/why dropped/i).first()).toBeVisible();
        await expect(page.getByText(/accepted best offer/i).first()).toBeVisible();
        await expect(page.getByText(/demo marketplace|demo auction|demo show table/i).first()).toBeVisible();
        const mark = page.getByTestId('card-mark');
        const before = (await mark.textContent()) ?? '';
        await page.getByRole('button', { name: /wrong card/i }).first().click();
        await expect(page.getByText(/excluded on this device/i).first()).toBeVisible();
        await expect(mark).not.toHaveText(before);
        await expect(page.getByRole('status', { name: /^live$/i })).toHaveCount(0);

        await page.goto('/#/');
        await expect(page.getByTestId('portfolio-index-compare')).toBeVisible({ timeout: 15_000 });
        await expect(page.getByTestId('index-gap-lines')).toContainText(/90 days/i, { timeout: 15_000 });
        await expect(page.getByTestId('index-gap-lines')).toContainText(/demo tape/i);
    });

    test('feature search opens and shows featured features', async ({ page }) => {
        await page.goto('/#/');
        await expect(page.locator('#main-content')).toBeVisible({ timeout: 15_000 });
        await page.locator('#main-content').click({ position: { x: 8, y: 8 } });
        await page.keyboard.press('Control+K');
        const dialog = page.getByRole('dialog', { name: /command palette/i });
        await expect(dialog).toBeVisible({ timeout: 10_000 });
        await expect(dialog.getByText(/navigate|features|run/i).first()).toBeVisible({ timeout: 5_000 });
    });
});
