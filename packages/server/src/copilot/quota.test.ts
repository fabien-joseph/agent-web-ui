import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fetchCopilotAccount, toAccountQuotas } from './quota.js';

/** What Copilot CLI 1.0.128 answered for a business account. */
const QUOTA = {
  quotaSnapshots: {
    chat: {
      isUnlimitedEntitlement: false,
      entitlementRequests: 200,
      usedRequests: 10,
      overage: 0,
      remainingPercentage: 94.8,
      resetDate: '2027-01-01T00:00:00.000Z',
      hasQuota: true,
      tokenBasedBilling: true,
    },
    completions: {
      isUnlimitedEntitlement: false,
      entitlementRequests: 2000,
      usedRequests: 0,
      overage: 0,
      remainingPercentage: 100,
      hasQuota: true,
    },
    premium_interactions: {
      isUnlimitedEntitlement: false,
      entitlementRequests: 0,
      usedRequests: 0,
      remainingPercentage: 0,
      hasQuota: false,
    },
  },
};

describe('toAccountQuotas', () => {
  it('keeps the quotas the plan includes', () => {
    expect(toAccountQuotas(QUOTA)).toEqual([
      {
        id: 'chat',
        unlimited: false,
        entitlement: 200,
        used: 10,
        remainingPercent: 94.8,
        overage: 0,
        resetDate: '2027-01-01T00:00:00.000Z',
      },
      {
        id: 'completions',
        unlimited: false,
        entitlement: 2000,
        used: 0,
        remainingPercent: 100,
        overage: 0,
      },
    ]);
  });

  it('reads unlimited quotas and ignores what it does not understand', () => {
    expect(
      toAccountQuotas({
        quotaSnapshots: {
          chat: { isUnlimitedEntitlement: true, entitlementRequests: -1, resetDate: 'soon' },
          odd: 'x',
        },
      }),
    ).toEqual([
      { id: 'chat', unlimited: true, entitlement: 0, used: 0, remainingPercent: 100, overage: 0 },
    ]);
    expect(toAccountQuotas(undefined)).toEqual([]);
    expect(toAccountQuotas({ quotaSnapshots: null })).toEqual([]);
  });
});

const FAKE_HEADLESS = `
let buffer = Buffer.alloc(0);
const reply = (id, result) => {
  const body = JSON.stringify({ jsonrpc: '2.0', id, result });
  process.stdout.write('Content-Length: ' + Buffer.byteLength(body) + '\\r\\n\\r\\n' + body);
};
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const end = buffer.indexOf('\\r\\n\\r\\n');
    if (end < 0) return;
    const length = Number(/Content-Length: (\\d+)/.exec(buffer.subarray(0, end).toString())[1]);
    if (buffer.length < end + 4 + length) return;
    const message = JSON.parse(buffer.subarray(end + 4, end + 4 + length).toString());
    buffer = buffer.subarray(end + 4 + length);
    if (message.method === 'account.getQuota') reply(message.id, ${JSON.stringify(QUOTA)});
    else if (message.method === 'auth.getStatus') reply(message.id, { login: 'someone' });
  }
});
`;

function script(source: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'agent-web-ui-quota-'));
  const file = path.join(dir, 'headless.cjs');
  writeFileSync(file, source);
  return file;
}

describe('fetchCopilotAccount', () => {
  it('reads the quotas and who is signed in over the headless protocol', async () => {
    const usage = await fetchCopilotAccount({
      command: process.execPath,
      args: [script(FAKE_HEADLESS)],
      cwd: process.cwd(),
    });
    expect(usage?.login).toBe('someone');
    expect(usage?.quotas.map((q) => q.id)).toEqual(['chat', 'completions']);
  });

  it('gives nothing when the command fails', async () => {
    const lines: string[] = [];
    const usage = await fetchCopilotAccount({
      command: path.join(tmpdir(), 'no-such-copilot'),
      cwd: process.cwd(),
      debug: (line) => lines.push(line),
    });
    expect(usage).toBeNull();
    expect(lines.join('\n')).toContain('copilot account unavailable');
  });
});
