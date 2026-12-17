import type { Usage } from '@agent-web-ui/shared';

/** Compact token count: 950, 1.5k, 15k, 128k, 1.2M. */
export function formatTokens(n: number): string {
  if (n < 1000) return String(Math.round(n));
  if (n < 10_000) return `${String(Math.round(n / 100) / 10)}k`;
  if (n < 1_000_000) return `${String(Math.round(n / 1000))}k`;
  return `${String(Math.round(n / 100_000) / 10)}M`;
}

export function usagePercent(usage: Usage): number {
  if (usage.contextSize <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((usage.usedTokens / usage.contextSize) * 100)));
}

export function formatCost(cost: { amount: number; currency: string }): string {
  const digits = cost.amount > 0 && cost.amount < 0.01 ? 4 : 2;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: cost.currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(cost.amount);
  } catch {
    return `${cost.amount.toFixed(digits)} ${cost.currency}`;
  }
}

/** Short label, e.g. `12% · 15k/128k · $0.02`. */
export function formatUsage(usage: Usage): string {
  const parts = [
    `${String(usagePercent(usage))}%`,
    `${formatTokens(usage.usedTokens)}/${formatTokens(usage.contextSize)}`,
  ];
  if (usage.cost) parts.push(formatCost(usage.cost));
  return parts.join(' · ');
}

/** Tooltip with the exact numbers. */
export function usageTitle(usage: Usage): string {
  const nf = new Intl.NumberFormat('en-US');
  const base = `${nf.format(usage.usedTokens)} of ${nf.format(usage.contextSize)} tokens used (${String(usagePercent(usage))}%)`;
  return usage.cost ? `${base} · cost ${formatCost(usage.cost)}` : base;
}

export type UsageLevel = 'ok' | 'warn' | 'danger';

export function usageLevel(percent: number): UsageLevel {
  return percent >= 90 ? 'danger' : percent >= 70 ? 'warn' : 'ok';
}

export const MINUTE = 60_000;

/** "just now", "5 min ago", "2 h ago", or a short date. */
export function formatRelativeTime(timestamp: number, now: number): string {
  const elapsed = Math.max(0, now - timestamp);
  if (elapsed < MINUTE) return 'just now';
  const minutes = Math.floor(elapsed / MINUTE);
  if (minutes < 60) return `${String(minutes)} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)} h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** A file size: "812 B", "4.2 KB", "13 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const rounded = value < 10 ? value.toFixed(1).replace(/\.0$/, '') : String(Math.round(value));
  return `${rounded} ${units[unit] ?? 'GB'}`;
}
