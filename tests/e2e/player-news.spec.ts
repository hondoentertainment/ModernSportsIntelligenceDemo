import { expect, test, type Page } from '@playwright/test';
import { enterDemoMode } from '../helpers/e2eAuth';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** Answers for the names the book asks about, in the shape the MLB Stats API uses. */
async function mockMlb(page: Page) {
  await page.route('https://statsapi.mlb.com/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } });
    if (url.pathname.endsWith('/people/search')) {
      const names = (url.searchParams.get('names') ?? '').split(',');
      return json({
        people: names
          .filter((name) => name !== 'Cristian Hernandez')
          .map((fullName) => ({
            id: 1000 + [...fullName].reduce((sum, char) => sum * 31 + char.charCodeAt(0), 7) % 1e9,
            fullName, active: true, birthDate: '2000-01-01', mlbDebutDate: '2022-04-08',
            currentTeam: { name: 'Seattle Mariners' }, primaryPosition: { abbreviation: 'CF' },
          })),
      });
    }
    if (url.pathname.endsWith('/people')) {
      const ids = (url.searchParams.get('personIds') ?? '').split(',').map(Number);
      return json({
        people: ids.map((id, index) => ({
          id,
          transactions: index === 0
            ? [{ date: day(-5), typeCode: 'TR', description: 'Test Club traded the player to Seattle Mariners.' }]
            : [],
        })),
      });
    }
    return json({});
  });
}

test('news about held players shows, and opens the sold comps for that card', async ({ page }) => {
  await mockMlb(page);
  await enterDemoMode(page);
  await page.goto('/#/mlb-stats');
  const panel = page.getByRole('region', { name: 'News about your players' });
  await expect(panel.getByText('New club').first()).toBeVisible();
  await expect(panel.getByText(/traded the player to Seattle Mariners/).first()).toBeVisible();
  await panel.getByRole('button', { name: /^Reprice/ }).first().click();
  await expect(page.getByRole('dialog', { name: 'Your sold comps' })).toBeVisible();
});

test('the page says so when MLB does not answer', async ({ page }) => {
  await page.route('https://statsapi.mlb.com/**', (route) => route.abort());
  await enterDemoMode(page);
  await page.goto('/#/mlb-stats');
  await expect(page.getByText("MLB didn't answer, so there is no news to show right now.")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('a card can be removed from the collection and put back', async ({ page }) => {
  await enterDemoMode(page);
  await page.goto('/#/collection');
  await page.getByRole('button', { name: /^Remove (?!.*favorites)/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Remove card' });
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText(/removed from collection/)).toBeVisible();
  await page.getByRole('button', { name: 'Undo Remove' }).click();
  await expect(dialog).toBeHidden();
});

test('a selected card can be marked as sold with its price', async ({ page }) => {
  await enterDemoMode(page);
  await page.goto('/#/collection');
  await page.getByRole('checkbox', { name: /^Select / }).first().click();
  await page.getByRole('button', { name: 'Mark Sold' }).click();
  const dialog = page.getByRole('dialog', { name: 'Mark as sold' });
  await dialog.getByLabel('Sale price ($)').fill('125');
  await dialog.getByRole('button', { name: 'Save sale' }).click();
  await expect(page.getByText('1 card marked as sold.')).toBeVisible();
});

test('the dashboard cards below the fold open their details', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await mockMlb(page);
  await enterDemoMode(page);
  await page.evaluate(() => localStorage.setItem('lastMorningBriefing', JSON.stringify(new Date().toDateString())));
  await page.goto('/#/');
  await expect(page.getByRole('region', { name: 'Player news' })).toBeVisible();
  await page.getByRole('button', { name: /view all/i }).first().click();
  await expect(page.getByRole('heading', { name: /achievement/i }).first()).toBeVisible();
  expect(errors).toEqual([]);
});
