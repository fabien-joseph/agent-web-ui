import { expect, test } from './fixtures.js';

test('serves the web UI', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Omniscient/);
  await expect(page.getByRole('textbox')).toBeVisible();
});
