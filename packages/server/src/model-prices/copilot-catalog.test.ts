import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fetchCopilotPrices, isCopilotCommand, toModelPrices } from './copilot-catalog.js';

describe('isCopilotCommand', () => {
  it.each([
    ['copilot', true],
    ['/usr/local/bin/copilot', true],
    ['C:\\tools\\copilot.exe', process.platform === 'win32'],
    ['node', false],
    ['copilot-wrapper', false],
  ])('%s → %s', (command, expected) => {
    expect(isCopilotCommand(command)).toBe(expected);
  });
});

describe('toModelPrices', () => {
  it('converts prices per batch to AI credits per million tokens', () => {
    const prices = toModelPrices(
      [
        {
          id: 'sonnet',
          billing: {
            tokenPrices: { inputPrice: 0.2, outputPrice: 1, cacheReadPrice: 0.01, batchSize: 1000 },
          },
        },
        {
          id: 'opus',
          billing: { tokenPrices: { inputPrice: 400_000_000_000, outputPrice: 2e12 } },
        },
        { id: 'terra', billing: { tokenPrices: { inputPrice: 100, cacheWritePrice: 125 } } },
        { id: 'auto', billing: { multiplier: 1 } },
        { id: 'odd', billing: { tokenPrices: { inputPrice: 'cheap', outputPrice: -1 } } },
        { id: 'strange-unit', billing: { tokenPrices: { inputPrice: 1 } } },
        { billing: { tokenPrices: { inputPrice: 1 } } },
      ],
      [
        { modelId: 'opus', unit: 'nano_aiu' },
        { modelId: 'strange-unit', unit: 'dollars' },
      ],
    );
    expect(Object.fromEntries(prices)).toEqual({
      sonnet: { input: 200, output: 1000, cacheRead: 10 },
      opus: { input: 400, output: 2000 },
      terra: { input: 100, cacheWrite: 125 },
    });
  });

  it('ignores malformed input', () => {
    expect(toModelPrices(undefined, undefined).size).toBe(0);
    expect(toModelPrices({ models: [] }, 'units').size).toBe(0);
  });
});

/** A stand-in for `copilot --headless --stdio`, speaking vscode-jsonrpc framing. */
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
    if (message.method === 'models.list') {
      reply(message.id, { models: [{ id: 'm1', billing: { tokenPrices: { inputPrice: 3, outputPrice: 15 } } }] });
    } else if (message.method === 'models.listTokenPriceUnits') {
      reply(message.id, { units: [{ modelId: 'm1', unit: 'ai_credits' }] });
    }
  }
});
`;

function script(source: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'agent-web-ui-catalog-'));
  const file = path.join(dir, 'headless.cjs');
  writeFileSync(file, source);
  return file;
}

describe('fetchCopilotPrices', () => {
  it('reads the catalog over the headless protocol', async () => {
    const prices = await fetchCopilotPrices({
      command: process.execPath,
      args: [script(FAKE_HEADLESS)],
      cwd: process.cwd(),
    });
    expect(Object.fromEntries(prices)).toEqual({ m1: { input: 3, output: 15 } });
  });

  it('gives no prices when the command fails, exits or hangs', async () => {
    const lines: string[] = [];
    const missing = await fetchCopilotPrices({
      command: path.join(tmpdir(), 'no-such-copilot'),
      cwd: process.cwd(),
      debug: (line) => lines.push(line),
    });
    expect(missing.size).toBe(0);
    expect(lines.join('\n')).toContain('copilot catalog unavailable');

    const exiting = await fetchCopilotPrices({
      command: process.execPath,
      args: ['-e', 'process.exit(3)'],
      cwd: process.cwd(),
    });
    expect(exiting.size).toBe(0);

    const hanging = await fetchCopilotPrices({
      command: process.execPath,
      args: ['-e', 'setInterval(() => {}, 1000)'],
      cwd: process.cwd(),
      timeoutMs: 300,
    });
    expect(hanging.size).toBe(0);
  });
});
