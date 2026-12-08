import { expect, test } from '@playwright/test';

const SLUG = 'riley-greene-2019-silver-499-psa-9';

async function openLoggedOut(page: import('@playwright/test').Page, hashPath: string) {
  await page.context().clearCookies();
  await page.goto('/#/login');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.goto(hashPath);
}

test.describe('Public reach', () => {
  test('a demo-tape card is public and does not require login', async ({ page }) => {
    await openLoggedOut(page, `/#/c/${SLUG}`);
    await expect(page).not.toHaveURL(/login/);
    await expect(page.getByRole('heading', { name: /riley greene/i })).toBeVisible();
    await expect(page.getByRole('status').first()).toContainText(/demo/i);
    await expect(page.getByText(/confidence/i).first()).toBeVisible();
    await expect(page.getByText(/\d of 5/).first()).toBeVisible();
    await expect(page.getByText(/\d+ comps/).first()).toBeVisible();
    await expect(page.getByText(/demo estimate/i).first()).toBeVisible();
    await expect(page.getByText(/not a recorded sale/i)).toBeVisible();
    await expect(page.locator('svg.recharts-surface')).toHaveCount(0);
    await expect(page.getByRole('status', { name: /^live$/i })).toHaveCount(0);
    await page.getByRole('link', { name: /track this card/i }).click();
    await expect(page).toHaveURL(/signup\?track=riley-greene-2019-silver-499-psa-9/);
    await expect(page.getByText(/demo estimate/i).first()).toBeVisible();
  });

  test('the weekly brief is public and the email stays a preview', async ({ page }) => {
    await openLoggedOut(page, '/#/market-brief');
    await expect(page).not.toHaveURL(/login/);
    await expect(page.getByRole('heading', { name: /weekly market brief/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^indexes$/i })).toBeVisible();
    await expect(page.getByText(/nba rookies/i).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /movers up/i })).toBeVisible();
    await expect(page.getByText(/demo hot and cold calls/i).first()).toBeVisible();
    await expect(page.getByText(/Buy|Watch|Sell/).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /email preview/i })).toBeVisible();
    await expect(page.getByText(/this preview is not sent/i).first()).toBeVisible();
    await expect(page.getByRole('status').first()).toContainText(/demo/i);
    await expect(page.getByRole('status', { name: /^live$/i })).toHaveCount(0);
  });

  test('an unknown slug stays public and does not invent a price', async ({ page }) => {
    await openLoggedOut(page, '/#/c/not-a-real-card');
    await expect(page).not.toHaveURL(/login/);
    await expect(page.getByRole('heading', { name: /not on the demo tape/i })).toBeVisible();
  });

  test('prerendered path, canonical, and sitemap are crawlable', async ({ page }) => {
    const response = await page.goto(`/c/${SLUG}`);
    expect(response?.status()).toBeLessThan(400);
    await expect(page.getByRole('heading', { name: /riley greene/i })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`/c/${SLUG}$`));
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /riley greene/i);
    const ld = await page.locator('script[type="application/ld+json"]').textContent();
    expect(ld?.toLowerCase()).toContain('demo estimate');
    expect(ld).not.toMatch(/"@type"\s*:\s*"Offer"/);

    const sitemap = await page.request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    const xml = await sitemap.text();
    expect(xml).toContain(`/c/${SLUG}`);
    expect(xml).toContain('/market-brief');
    expect(xml).toContain('/c</loc>');
  });
});
