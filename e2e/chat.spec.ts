import { expect, test, type Page } from '@playwright/test';

async function openChat(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('status')).toHaveText('Ready');
}

async function send(page: Page, text: string) {
  await page.getByLabel('Message').fill(text);
  await page.getByLabel('Message').press('Enter');
}

test('shows the agent and working directory', async ({ page }) => {
  await openChat(page);
  await expect(page.getByText(/mock-agent 0\.0\.0/)).toBeVisible();
});

test('streams a Markdown answer', async ({ page }) => {
  await openChat(page);
  await send(page, 'hello world');

  await expect(page.getByTestId('user-message')).toHaveText(/hello world/);
  const answer = page.getByTestId('agent-message');
  await expect(answer).toContainText('You said: hello world');
  await expect(answer.locator('strong')).toHaveText('hello world');
  await expect(answer.locator('pre code.language-ts')).toContainText('export function greet');
  await expect(answer.locator('pre code.language-diff')).toContainText('+const answer = 42;');
  await expect(page.getByTestId('status')).toHaveText('Ready');
});

test('shows the context usage after a turn', async ({ page }) => {
  await openChat(page);
  await expect(page.getByTestId('usage')).toHaveCount(0);
  await send(page, 'hello');
  await expect(page.getByTestId('status')).toHaveText('Ready');
  const usage = page.getByTestId('usage');
  await expect(usage).toBeVisible();
  await expect(usage).toContainText('/128k');
  await usage.hover();
  await expect(page.getByRole('tooltip')).toContainText(/of 128,000 tokens/);
});

test('approves a file edit', async ({ page }) => {
  await openChat(page);
  await send(page, 'permission');

  const request = page.getByTestId('permission-request');
  await expect(request).toContainText('Edit src/example.ts');
  await expect(request).toContainText('const answer = 42;');
  await request.getByRole('button', { name: 'Allow', exact: true }).click();

  await expect(request).toContainText('Answered: Allow');
  // Collapsed to one summary line: no option buttons left, details on demand.
  await expect(request.getByRole('button', { name: 'Allow', exact: true })).toHaveCount(0);
  await expect(request.getByRole('button', { expanded: false })).toHaveCount(1);
  await expect(page.getByTestId('agent-message').last()).toContainText('src/example.ts updated');
  await expect(page.getByTestId('tool-call')).toContainText('completed');
});

test('rejects a file edit', async ({ page }) => {
  await openChat(page);
  await send(page, 'permission');

  await page.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByTestId('agent-message').last()).toContainText('did not change the file');
  await expect(page.getByTestId('tool-call')).toContainText('failed');
});

test('never approves on its own: the request waits for the user', async ({ page }) => {
  await openChat(page);
  await send(page, 'permission');

  const request = page.getByTestId('permission-request');
  await expect(request.getByRole('button', { name: 'Allow', exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(request.getByRole('button', { name: 'Allow', exact: true })).toBeVisible();
  await expect(page.getByTestId('status')).toHaveText('Agent is working…');
});

test('stops a running turn', async ({ page }) => {
  await openChat(page);
  await send(page, 'slow');

  await expect(page.getByTestId('agent-message')).toContainText('Slow chunk 1.');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByTestId('notice')).toContainText(/cancel/i);
  await expect(page.getByTestId('status')).toHaveText('Ready');
});

test('cancelling dismisses a pending permission request', async ({ page }) => {
  await openChat(page);
  await send(page, 'permission');

  const request = page.getByTestId('permission-request');
  await expect(request.getByRole('button', { name: 'Allow', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(request).toContainText('No longer needed');
  await expect(page.getByTestId('status')).toHaveText('Ready');
});

test('shows an agent error and stays usable', async ({ page }) => {
  await openChat(page);
  await send(page, 'error');
  await expect(page.getByTestId('notice')).toContainText('scenario "error"');

  await send(page, 'still there?');
  await expect(page.getByTestId('agent-message')).toContainText('still there?');
});

test('picks the model and shows it to the agent', async ({ page }) => {
  await openChat(page);
  const model = page.getByTestId('setting-model');
  const mode = page.getByTestId('setting-mode');
  await expect(model).toHaveText('Mock Fast');
  await expect(mode).toHaveText('Agent');
  await mode.click();
  await expect(page.getByRole('option', { name: 'Autopilot' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await model.click();
  await page.getByRole('option', { name: 'Mock Smart' }).click();
  await expect(model).toHaveText('Mock Smart');
  await send(page, 'settings');
  await expect(page.getByTestId('agent-message')).toContainText('Model: Mock Smart.');
});

test('follows a mode change made by the agent', async ({ page }) => {
  await openChat(page);
  await send(page, 'plan');
  await expect(page.getByTestId('agent-message')).toContainText('Switched to Plan mode.');
  await expect(page.getByTestId('setting-mode')).toHaveText('Plan');
});

test('keeps the conversation after a reload', async ({ page }) => {
  await openChat(page);
  await send(page, 'hello');
  await expect(page.getByTestId('agent-message')).toContainText('You said: hello');

  await page.reload();
  await expect(page.getByTestId('status')).toHaveText('Ready');
  await expect(page.getByTestId('user-message')).toHaveText(/hello/);
  await expect(page.getByTestId('agent-message')).toContainText('You said: hello');
});

test('resumes a pending permission request after a reload', async ({ page }) => {
  await openChat(page);
  await send(page, 'permission');
  const request = page.getByTestId('permission-request');
  await expect(request.getByRole('button', { name: 'Allow', exact: true })).toBeVisible();

  await page.reload();
  await expect(request).toHaveCount(1);
  await expect(request.getByRole('button', { name: 'Allow', exact: true })).toBeVisible();
  await request.getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(request).toContainText('Answered: Allow');
  await expect(page.getByTestId('agent-message').last()).toContainText('Done:');
  await expect(page.getByTestId('status')).toHaveText('Ready');
});

test('starts a new conversation', async ({ page }) => {
  await openChat(page);
  await send(page, 'hello');
  await expect(page.getByTestId('agent-message')).toContainText('You said: hello');

  await expect(page.getByTestId('status')).toHaveText('Ready');

  await page.getByTestId('new-conversation').click();
  await expect(page.getByTestId('user-message')).toHaveCount(0);
  await expect(page.getByTestId('agent-message')).toHaveCount(0);

  await send(page, 'again');
  await expect(page.getByTestId('agent-message')).toContainText('You said: again');
  await expect(page.getByTestId('user-message')).toHaveCount(1);
});

test('confirms before replacing a running turn', async ({ page }) => {
  await openChat(page);
  await send(page, 'slow');
  await expect(page.getByTestId('agent-message')).toContainText('Slow chunk 1.');

  page.once('dialog', (dialog) => void dialog.dismiss());
  await page.getByTestId('new-conversation').click();
  await expect(page.getByTestId('user-message')).toHaveCount(1);

  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByTestId('new-conversation').click();
  await expect(page.getByTestId('user-message')).toHaveCount(0);
  await expect(page.getByTestId('status')).toHaveText('Ready');
});

test('notifies when the answer is ready while the tab is hidden', async ({ page }) => {
  // Simulate a hidden tab, and replace the Notification API (headless Chromium
  // cannot show notifications) with a recorder.
  await page.addInitScript({
    content: `
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      window.shownNotifications = [];
      window.Notification = class {
        static permission = 'granted';
        static requestPermission() { return Promise.resolve('granted'); }
        constructor(title) { window.shownNotifications.push(title); }
        close() {}
      };
    `,
  });
  await openChat(page);
  await send(page, 'hello');
  await expect(page.getByTestId('agent-message').last()).toContainText('You said');
  await expect(page).toHaveTitle(/^● /);
  await expect
    .poll(() => page.evaluate('window.shownNotifications'))
    .toEqual(['mock-agent has finished']);
});

test('shows the agent plan above the composer', async ({ page }) => {
  await openChat(page);
  await send(page, 'todo');
  const plan = page.getByTestId('plan');
  await expect(plan).toContainText('Plan completed');
  await expect(plan).toContainText('3/3');
  await plan.getByRole('button').click();
  await expect(plan.getByRole('listitem')).toHaveText([
    /Read the project files/,
    /Write the change/,
    /Run the tests/,
  ]);

  // A finished plan goes away with the next request.
  await send(page, 'hello');
  await expect(plan).toHaveCount(0);
});

const TINY_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('shows the attach button', async ({ page }) => {
  await openChat(page);
  await expect(page.getByRole('button', { name: 'Attach images' })).toBeVisible();
});

test('sends an image the agent receives, and replays it after a reload', async ({ page }) => {
  await openChat(page);
  await page.getByTestId('attach-input').setInputFiles({
    name: 'tiny.png',
    mimeType: 'image/png',
    buffer: Buffer.from(TINY_PNG, 'base64'),
  });
  await expect(page.getByTestId('attachment')).toHaveCount(1);
  await send(page, 'look');
  await expect(page.getByTestId('agent-message')).toContainText('I received 1 image(s): image/png');
  await expect(page.getByTestId('user-image')).toHaveCount(1);
  await expect(page.getByTestId('attachment')).toHaveCount(0);
  await expect(page.getByTestId('status')).toHaveText('Ready');

  await page.reload();
  await expect(page.getByTestId('status')).toHaveText('Ready');
  await expect(page.getByTestId('user-image')).toHaveCount(1);
});

test('recalls sent messages with the arrow keys, even after a reload', async ({ page }) => {
  await openChat(page);
  await send(page, 'hello');
  await expect(page.getByTestId('agent-message').last()).toContainText('You said');
  const input = page.getByRole('textbox', { name: 'Message' });
  await expect(input).toBeEnabled();
  await input.press('ArrowUp');
  await expect(input).toHaveValue('hello');
  await input.press('ArrowDown');
  await expect(input).toHaveValue('');

  await page.reload();
  await expect(input).toBeEnabled();
  await input.press('ArrowUp');
  await expect(input).toHaveValue('hello');
});

test('autocompletes slash commands and runs them', async ({ page }) => {
  await openChat(page);
  const input = page.getByRole('textbox', { name: 'Message' });
  await input.fill('/');
  const menu = page.getByTestId('command-menu');
  await expect(menu).toBeVisible();
  for (const name of ['/usage', '/review', '/compact']) {
    await expect(menu.getByRole('option', { name })).toBeVisible();
  }
  for (const name of ['/model', '/allow-all', '/autopilot', '/permissions']) {
    await expect(menu.getByRole('option', { name })).toHaveCount(0);
  }

  await input.fill('/us');
  await input.press('Enter');
  await expect(input).toHaveValue('/usage ');
  await input.press('Enter');
  await expect(page.getByTestId('agent-message').last()).toContainText('Ran command /usage.');

  await expect(input).toBeEnabled();
  await send(page, '/allow-all on');
  await expect(page.getByText('/allow-all is disabled here')).toBeVisible();
});
