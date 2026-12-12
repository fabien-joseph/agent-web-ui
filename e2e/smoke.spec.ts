import { expect, test } from '@playwright/test';

test('serves the web UI', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/agent-web-ui/);
  await expect(page.getByRole('textbox')).toBeVisible();
});
