import type { AccountQuota, AccountUsage } from '@agent-web-ui/shared';
import { withCopilotHeadless, type HeadlessOptions } from './headless.js';

interface QuotaSnapshot {
  isUnlimitedEntitlement?: unknown;
  entitlementRequests?: unknown;
  usedRequests?: unknown;
  remainingPercentage?: unknown;
  overage?: unknown;
  resetDate?: unknown;
  hasQuota?: unknown;
}

const number = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;

/**
 * Turns `account.getQuota` (Copilot CLI 1.0.128) into quotas. Those the plan
 * does not include (`hasQuota: false`) are left out. Seen for a business
 * account: `chat` (200, token-based), `completions` (2000), and
 * `premium_interactions` without quota.
 */
export function toAccountQuotas(result: unknown): AccountQuota[] {
  const snapshots = (result as { quotaSnapshots?: unknown } | undefined)?.quotaSnapshots;
  if (typeof snapshots !== 'object' || snapshots === null) return [];
  const quotas: AccountQuota[] = [];
  for (const [id, value] of Object.entries(snapshots as Record<string, unknown>)) {
    if (typeof value !== 'object' || value === null) continue;
    const snapshot = value as QuotaSnapshot;
    if (snapshot.hasQuota === false) continue;
    const unlimited = snapshot.isUnlimitedEntitlement === true;
    const quota: AccountQuota = {
      id,
      unlimited,
      entitlement: unlimited ? 0 : number(snapshot.entitlementRequests),
      used: number(snapshot.usedRequests),
      remainingPercent: unlimited ? 100 : Math.min(100, number(snapshot.remainingPercentage)),
      overage: number(snapshot.overage),
    };
    if (typeof snapshot.resetDate === 'string' && !Number.isNaN(Date.parse(snapshot.resetDate))) {
      quota.resetDate = snapshot.resetDate;
    }
    quotas.push(quota);
  }
  return quotas;
}

/** Reads the account's quotas from the Copilot CLI; null on any failure or without quotas. */
export async function fetchCopilotAccount(options: HeadlessOptions): Promise<AccountUsage | null> {
  const debug = options.debug ?? (() => undefined);
  try {
    return await withCopilotHeadless(options, async (call) => {
      const quotas = toAccountQuotas(await call('account.getQuota'));
      debug(`copilot account: ${JSON.stringify(quotas)}`);
      if (quotas.length === 0) return null;
      const auth = (await call('auth.getStatus')) as { login?: unknown } | undefined;
      return {
        ...(typeof auth?.login === 'string' ? { login: auth.login } : {}),
        quotas,
        updatedAt: Date.now(),
      };
    });
  } catch (error) {
    debug(`copilot account unavailable: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
