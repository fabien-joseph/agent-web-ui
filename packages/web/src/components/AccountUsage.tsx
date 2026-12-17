import type { AccountQuota, AccountUsage as Usage } from '@agent-web-ui/shared';
import { formatRelativeTime, usageLevel } from '../format.ts';
import { Tooltip } from './Tooltip.tsx';

const LABELS: Record<string, string> = {
  chat: 'Chat',
  completions: 'Completions',
  premium_interactions: 'Premium requests',
};

function quotaLabel(id: string): string {
  return LABELS[id] ?? id.charAt(0).toUpperCase() + id.slice(1).replace(/_/g, ' ');
}

/** Share of the quota used, 0 to 100 (from what remains: more precise than the counts). */
function usedPercent(quota: AccountQuota): number {
  if (quota.unlimited) return 0;
  return Math.min(100, Math.max(0, 100 - quota.remainingPercent));
}

function formatNumber(n: number): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

function formatReset(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function quotaDetail(quota: AccountQuota): string {
  if (quota.unlimited) return `${quotaLabel(quota.id)}: unlimited`;
  const parts = [
    `${formatNumber(quota.used)} of ${formatNumber(quota.entitlement)} used`,
    `${formatNumber(quota.remainingPercent)}% left`,
  ];
  if (quota.overage > 0) parts.push(`${formatNumber(quota.overage)} over the quota`);
  if (quota.resetDate) parts.push(`resets ${formatReset(quota.resetDate)}`);
  return `${quotaLabel(quota.id)}: ${parts.join(' · ')}`;
}

/**
 * The account's quotas, for every conversation and every tool using the
 * same account (bottom left, like the plan usage in Claude). The context
 * usage of one conversation stays in its composer.
 */
export function AccountUsage({ usage, now }: { usage: Usage; now: number }) {
  const reset = usage.quotas.find((q) => q.resetDate !== undefined)?.resetDate;
  return (
    <section className="account-usage" aria-label="Account usage" data-testid="account-usage">
      <div className="account-head">
        <span className="account-title">Copilot</span>
        {usage.login ? <span className="account-login">{usage.login}</span> : null}
      </div>
      <ul className="account-quotas">
        {usage.quotas.map((quota) => {
          const percent = usedPercent(quota);
          return (
            <li key={quota.id}>
              <Tooltip content={quotaDetail(quota)}>
                <div
                  className={`account-quota usage-${usageLevel(percent)}`}
                  data-testid="account-quota"
                  tabIndex={0}
                  aria-label={quotaDetail(quota)}
                >
                  <div className="account-quota-line">
                    <span className="account-quota-label">{quotaLabel(quota.id)}</span>
                    <span className="account-quota-value">
                      {quota.unlimited
                        ? 'Unlimited'
                        : `${formatNumber(quota.used)} / ${formatNumber(quota.entitlement)}`}
                    </span>
                  </div>
                  <div className="account-bar" aria-hidden="true">
                    <div className="account-bar-fill" style={{ width: `${String(percent)}%` }} />
                  </div>
                </div>
              </Tooltip>
            </li>
          );
        })}
      </ul>
      <div className="account-foot">
        {reset ? `Resets ${formatReset(reset)} · ` : ''}
        updated {formatRelativeTime(usage.updatedAt, now)}
      </div>
    </section>
  );
}
