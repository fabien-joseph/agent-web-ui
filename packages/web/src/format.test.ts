import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatCost,
  formatTokens,
  formatUsage,
  usageLevel,
  usagePercent,
} from './format.ts';

describe('format', () => {
  it('formats token counts compactly', () => {
    expect(formatTokens(950)).toBe('950');
    expect(formatTokens(1500)).toBe('1.5k');
    expect(formatTokens(15_000)).toBe('15k');
    expect(formatTokens(128_000)).toBe('128k');
    expect(formatTokens(1_200_000)).toBe('1.2M');
  });

  it('computes a clamped percentage', () => {
    expect(usagePercent({ usedTokens: 15_360, contextSize: 128_000 })).toBe(12);
    expect(usagePercent({ usedTokens: 200, contextSize: 100 })).toBe(100);
    expect(usagePercent({ usedTokens: 5, contextSize: 0 })).toBe(0);
  });

  it('formats cost', () => {
    expect(formatCost({ amount: 0.0213, currency: 'USD' })).toBe('$0.02');
    expect(formatCost({ amount: 0.0004, currency: 'USD' })).toBe('$0.0004');
    expect(formatCost({ amount: 1.5, currency: 'not a currency' })).toBe('1.50 not a currency');
  });

  it('summarises usage', () => {
    expect(formatUsage({ usedTokens: 15_360, contextSize: 128_000 })).toBe('12% · 15k/128k');
    expect(
      formatUsage({
        usedTokens: 15_360,
        contextSize: 128_000,
        cost: { amount: 0.02, currency: 'USD' },
      }),
    ).toBe('12% · 15k/128k · $0.02');
  });

  it('maps percentages to levels', () => {
    expect(usageLevel(69)).toBe('ok');
    expect(usageLevel(70)).toBe('warn');
    expect(usageLevel(90)).toBe('danger');
  });
});

describe('formatBytes', () => {
  it('reads like a file size', () => {
    expect(formatBytes(812)).toBe('812 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(4300)).toBe('4.2 KB');
    expect(formatBytes(13 * 1024 * 1024)).toBe('13 MB');
    expect(formatBytes(25 * 1024 * 1024 - 1)).toBe('25 MB');
  });
});
