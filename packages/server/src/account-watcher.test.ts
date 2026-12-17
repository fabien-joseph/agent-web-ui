import type { AccountUsage } from '@agent-web-ui/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountWatcher } from './account-watcher.js';

const usage = (used: number): AccountUsage => ({
  quotas: [
    { id: 'chat', unlimited: false, entitlement: 200, used, remainingPercent: 50, overage: 0 },
  ],
  updatedAt: 0,
});

describe('AccountWatcher', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function watcher(watched = true) {
    let reads = 0;
    const load = vi.fn(() => Promise.resolve(usage(++reads)));
    const onUpdate = vi.fn();
    const w = new AccountWatcher({
      load,
      onUpdate,
      watched: () => watched,
      afterTurnMs: 1000,
      minIntervalMs: 5000,
      everyMs: 60_000,
    });
    return { w, load, onUpdate };
  }

  it('reads at start, then once a while after turns end', async () => {
    const { w, load, onUpdate } = watcher();
    w.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    expect(w.latest?.quotas[0]?.used).toBe(1);

    // Two turns ending close together: one read, not before the least interval.
    w.turnEnded();
    w.turnEnded();
    await vi.advanceTimersByTimeAsync(4000);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).toHaveBeenCalledTimes(2);
    expect(onUpdate).toHaveBeenLastCalledWith(usage(2));
    w.stop();
  });

  it('reads periodically only while someone looks', async () => {
    const looked = watcher(true);
    looked.w.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(looked.load).toHaveBeenCalledTimes(2);
    looked.w.stop();

    const alone = watcher(false);
    alone.w.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(alone.load).toHaveBeenCalledTimes(1);
    alone.w.stop();
  });

  it('keeps the last usage when a read fails', async () => {
    const onUpdate = vi.fn();
    const w = new AccountWatcher({
      load: () => Promise.reject(new Error('down')),
      onUpdate,
      watched: () => true,
    });
    w.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(onUpdate).not.toHaveBeenCalled();
    expect(w.latest).toBeNull();
    w.stop();
  });
});
