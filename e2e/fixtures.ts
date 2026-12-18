import { test as base } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** A free local port (briefly bound, then released). */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => {
        resolve(port);
      });
    });
  });
}

async function waitUntilServing(url: string): Promise<void> {
  const deadline = Date.now() + 15_000;
  for (;;) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not listening yet
    }
    if (Date.now() > deadline) throw new Error(`Server did not start at ${url}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/**
 * Every test gets its own server: conversations live in the server and are
 * shared by all its clients, so tests running in parallel would otherwise see
 * (and, when closing one, take over) each other's conversations.
 */
export const test = base.extend<{ server: string }>({
  // eslint-disable-next-line no-empty-pattern
  server: async ({}, use) => {
    const port = await freePort();
    const cache = mkdtempSync(path.join(tmpdir(), 'omniscient-e2e-'));
    const child = spawn(
      'node',
      // --here: the repository, never the knowledge base of the machine running the tests.
      ['packages/server/dist/bin.js', '--here', '--', 'node', 'packages/mock-agent/dist/bin.js'],
      {
        // Uploaded files, templates and notes go to temporary folders, not the user's.
        env: {
          ...process.env,
          PORT: String(port),
          MOCK_AGENT_DELAY_MS: '5',
          XDG_CACHE_HOME: cache,
          XDG_CONFIG_HOME: path.join(cache, 'config'),
          XDG_DATA_HOME: path.join(cache, 'data'),
        },
        stdio: 'ignore',
      },
    );
    const url = `http://127.0.0.1:${String(port)}`;
    try {
      await waitUntilServing(url);
      await use(url);
    } finally {
      child.kill();
    }
  },
  baseURL: async ({ server }, use) => {
    await use(server);
  },
});

export { expect } from '@playwright/test';
