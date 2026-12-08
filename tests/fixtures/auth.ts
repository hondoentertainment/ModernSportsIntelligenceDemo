import { expect, type Page } from '@playwright/test';

/** Demo login helper - use when Supabase is in demo mode (no credentials). */
export async function demoLogin(page: Page): Promise<void> {
    await page.goto('/login');
    const demoButton = page.getByRole('button', { name: /try the demo|enter demo mode|^demo$/i });
    await expect(demoButton).toBeVisible({ timeout: 15_000 });
    await demoButton.click();
    await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
    await expect(page.getByRole('complementary', { name: /main navigation/i })).toBeVisible({ timeout: 15_000 });
}

/** Clear session (localStorage + cookies) to simulate logged-out state. */
export async function clearSession(page: Page): Promise<void> {
    await page.context().clearCookies();
    await page.goto('/login');
    await page.evaluate(() => {
        localStorage.removeItem('msi_demo_session');
        localStorage.clear();
    });
}
