import path from 'node:path';
import type { TokenPricing } from '@agent-web-ui/shared';
import { withCopilotHeadless, type HeadlessOptions } from './headless.js';

// Model token prices, read from the Copilot CLI catalog (see headless.ts).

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

/** Reads the model prices from the Copilot CLI. Resolves to an empty map on any failure. */
export async function fetchCopilotPrices(
  options: HeadlessOptions,
): Promise<Map<string, TokenPricing>> {
  const debug = options.debug ?? (() => undefined);
  try {
    return await withCopilotHeadless(options, async (call) => {
      const list = (await call('models.list')) as { models?: unknown } | undefined;
      const units = (await call('models.listTokenPriceUnits')) as { units?: unknown } | undefined;
      const prices = toModelPrices(list?.models, units?.units);
      debug(`copilot catalog: prices for ${String(prices.size)} model(s)`);
      for (const [id, pricing] of prices) debug(`   ${id} ${JSON.stringify(pricing)}`);
      return prices;
    });
  } catch (error) {
    debug(`copilot catalog unavailable: ${error instanceof Error ? error.message : String(error)}`);
    return new Map();
  }
}
