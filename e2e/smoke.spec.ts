import { expect, test } from '@playwright/test';

test('serves the web UI', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'agent-web-ui' })).toBeVisible();
});
