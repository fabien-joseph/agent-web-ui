import type { AccountUsage } from '@agent-web-ui/shared';

export interface AccountWatcherOptions {
  /** Reads the usage; null when it cannot be read. */
  load: () => Promise<AccountUsage | null>;
  onUpdate: (usage: AccountUsage) => void;
  /** Whether someone looks (a tab is open): periodic reads happen only then. */
  watched: () => boolean;
  /** Wait after a turn ends, so that the provider has counted it (default 10 s). */
  afterTurnMs?: number;
  /** Least time between two reads (default 30 s): each starts a process. */
  minIntervalMs?: number;
  /** Periodic read, for what other tools used (default 10 min). */
  everyMs?: number;
}

const AFTER_TURN_MS = 10_000;
const MIN_INTERVAL_MS = 30_000;
const EVERY_MS = 10 * 60_000;

/**
 * Keeps the account's usage up to date: read at start, some time after
 * turns end (several turns ending close together cause one read), and
 * every few minutes while a tab is open.
 */
export class AccountWatcher {
  latest: AccountUsage | null = null;
  private loading = false;
  private lastRead = -Infinity;
  private timer: NodeJS.Timeout | null = null;
  private interval: NodeJS.Timeout | null = null;

  constructor(private readonly options: AccountWatcherOptions) {}

  start(): void {
    void this.read();
    this.interval = setInterval(() => {
      if (this.options.watched() && Date.now() - this.lastRead >= this.minInterval)
        void this.read();
    }, this.options.everyMs ?? EVERY_MS);
    this.interval.unref();
  }

  /** A turn ended somewhere: read again soon. */
  turnEnded(): void {
    if (this.timer) return;
    const delay = Math.max(
      this.options.afterTurnMs ?? AFTER_TURN_MS,
      this.lastRead + this.minInterval - Date.now(),
    );
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.read();
    }, delay);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.interval) clearInterval(this.interval);
    this.timer = null;
    this.interval = null;
  }

  private get minInterval(): number {
    return this.options.minIntervalMs ?? MIN_INTERVAL_MS;
  }

  private async read(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    this.lastRead = Date.now();
    try {
      const usage = await this.options.load();
      if (usage) {
        this.latest = usage;
        this.options.onUpdate(usage);
      }
    } catch {
      // Keep what was shown.
    } finally {
      this.loading = false;
    }
  }
}
