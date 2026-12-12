import { spawn } from 'node:child_process';
import path from 'node:path';
import type { TokenPricing } from '@agent-web-ui/shared';

/**
 * Copilot CLI publishes per-token model prices only through its own,
 * experimental SDK protocol (`copilot --headless --stdio`), not through ACP.
 * This module starts that mode once, reads the model catalog (read-only
 * calls: no session, no tool), and stops it. Any failure yields no prices.
 */

const TIMEOUT_MS = 30_000;
const MILLION = 1_000_000;
const NANO = 1_000_000_000;

/** Prices per model id. */
export type ModelPrices = ReadonlyMap<string, TokenPricing>;

/** Whether the agent command is the Copilot CLI, whose catalog we can read. */
export function isCopilotCommand(command: string): boolean {
  return /^copilot(\.exe|\.cmd)?$/i.test(path.basename(command));
}

interface CatalogModel {
  id?: unknown;
  billing?: {
    tokenPrices?: {
      inputPrice?: unknown;
      outputPrice?: unknown;
      cacheReadPrice?: unknown;
      cacheWritePrice?: unknown;
      batchSize?: unknown;
    };
  };
}

interface PriceUnit {
  modelId?: unknown;
  unit?: unknown;
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/**
 * Converts the catalog's prices (per billing batch, in AI credits or
 * nano-AIU) to AI credits per million tokens.
 */
export function toModelPrices(models: unknown, units: unknown): Map<string, TokenPricing> {
  const unitOf = new Map<string, unknown>();
  if (Array.isArray(units)) {
    for (const entry of units as PriceUnit[]) {
      if (typeof entry.modelId === 'string') unitOf.set(entry.modelId, entry.unit);
    }
  }
  const prices = new Map<string, TokenPricing>();
  if (!Array.isArray(models)) return prices;
  for (const model of models as CatalogModel[]) {
    const tokenPrices = model.billing?.tokenPrices;
    if (typeof model.id !== 'string' || !tokenPrices) continue;
    const unit = unitOf.get(model.id);
    if (unit !== undefined && unit !== 'ai_credits' && unit !== 'nano_aiu') continue;
    // Without a batch size, prices are taken as already per million tokens.
    const batch =
      finite(tokenPrices.batchSize) && tokenPrices.batchSize > 0 ? tokenPrices.batchSize : MILLION;
    const scale = MILLION / batch / (unit === 'nano_aiu' ? NANO : 1);
    const convert = (value: unknown) =>
      finite(value) ? Math.round(value * scale * 1000) / 1000 : undefined;
    const pricing: TokenPricing = {};
    const input = convert(tokenPrices.inputPrice);
    const output = convert(tokenPrices.outputPrice);
    const cacheRead = convert(tokenPrices.cacheReadPrice);
    const cacheWrite = convert(tokenPrices.cacheWritePrice);
    if (input !== undefined) pricing.input = input;
    if (output !== undefined) pricing.output = output;
    if (cacheRead !== undefined) pricing.cacheRead = cacheRead;
    if (cacheWrite !== undefined) pricing.cacheWrite = cacheWrite;
    if (Object.keys(pricing).length > 0) prices.set(model.id, pricing);
  }
  return prices;
}

export interface CatalogOptions {
  command: string;
  /** Arguments that start the headless SDK server (default `--headless --stdio`). */
  args?: string[];
  cwd: string;
  timeoutMs?: number;
  debug?: (line: string) => void;
}

/** Reads the model prices from the Copilot CLI. Resolves to an empty map on any failure. */
export async function fetchCopilotPrices(
  options: CatalogOptions,
): Promise<Map<string, TokenPricing>> {
  const debug = options.debug ?? (() => undefined);
  const child = spawn(options.command, options.args ?? ['--headless', '--stdio'], {
    cwd: options.cwd,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const pending = new Map<number, (result: unknown) => void>();
  let nextId = 1;
  let buffer = Buffer.alloc(0);

  const failed = new Promise<never>((_, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => {
      reject(new Error(`exited with code ${String(code)}`));
    });
    setTimeout(() => {
      reject(new Error('timed out'));
    }, options.timeoutMs ?? TIMEOUT_MS).unref();
  });

  // A dead child (EPIPE…) must not crash the server: `failed` reports it.
  child.stdin.on('error', () => undefined);
  child.stdout.on('error', () => undefined);
  // vscode-jsonrpc framing: "Content-Length: N\r\n\r\n" then N bytes of JSON.
  child.stdout.on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      const headerEnd = buffer.indexOf('\r\n\r\n');
      if (headerEnd < 0) return;
      const match = /Content-Length:\s*(\d+)/i.exec(buffer.subarray(0, headerEnd).toString());
      if (!match) {
        buffer = Buffer.alloc(0);
        return;
      }
      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (buffer.length < start + length) return;
      const body = buffer.subarray(start, start + length).toString();
      buffer = buffer.subarray(start + length);
      try {
        const message = JSON.parse(body) as { id?: unknown; result?: unknown; error?: unknown };
        if (typeof message.id === 'number') {
          pending.get(message.id)?.(message.error === undefined ? message.result : undefined);
          pending.delete(message.id);
        }
      } catch {
        // Not JSON: ignore.
      }
    }
  });

  const call = (method: string, params: object) =>
    Promise.race([
      new Promise<unknown>((resolve) => {
        const id = nextId++;
        pending.set(id, resolve);
        const body = JSON.stringify({ jsonrpc: '2.0', id, method, params });
        child.stdin.write(`Content-Length: ${String(Buffer.byteLength(body))}\r\n\r\n${body}`);
      }),
      failed,
    ]);

  try {
    const list = (await call('models.list', {})) as { models?: unknown } | undefined;
    const units = (await call('models.listTokenPriceUnits', {})) as { units?: unknown } | undefined;
    const prices = toModelPrices(list?.models, units?.units);
    debug(`copilot catalog: prices for ${String(prices.size)} model(s)`);
    for (const [id, pricing] of prices) debug(`   ${id} ${JSON.stringify(pricing)}`);
    return prices;
  } catch (error) {
    debug(`copilot catalog unavailable: ${error instanceof Error ? error.message : String(error)}`);
    return new Map();
  } finally {
    failed.catch(() => undefined);
    child.stdin.end();
    child.kill();
  }
}
