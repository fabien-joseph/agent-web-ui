const STORAGE_KEY = 'agent-web-ui.history';
export const MAX_HISTORY = 100;

function load(storage: Storage | undefined): string[] {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((e): e is string => typeof e === 'string').slice(-MAX_HISTORY)
      : [];
  } catch {
    return [];
  }
}

/**
 * Messages sent from this browser, oldest first, browsable like a shell
 * history: `previous` and `next` walk it, and walking past the newest entry
 * gives back the draft that was being typed.
 */
export class PromptHistory {
  private entries: string[];
  /** Position while browsing; null when editing the draft. */
  private index: number | null = null;
  private draft = '';

  constructor(private readonly storage: Storage | undefined = globalThis.localStorage) {
    this.entries = load(storage);
  }

  /** Records a sent message (a repeated one moves to the end). */
  add(text: string): void {
    const entry = text.trim();
    this.index = null;
    this.draft = '';
    if (entry === '') return;
    this.entries = [...this.entries.filter((e) => e !== entry), entry].slice(-MAX_HISTORY);
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.entries));
    } catch {
      // Storage full or unavailable: keep the in-memory history.
    }
  }

  /** The user edited the text: browsing starts again from the newest entry. */
  edited(): void {
    this.index = null;
  }

  /** The older entry, or null if there is none. `current` is saved as the draft. */
  previous(current: string): string | null {
    if (this.entries.length === 0 || this.index === 0) return null;
    if (this.index === null) {
      this.draft = current;
      this.index = this.entries.length;
    }
    this.index -= 1;
    return this.entries[this.index] ?? null;
  }

  /** The newer entry, the draft after the newest one, or null when not browsing. */
  next(): string | null {
    if (this.index === null) return null;
    this.index += 1;
    if (this.index >= this.entries.length) {
      this.index = null;
      return this.draft;
    }
    return this.entries[this.index] ?? null;
  }
}
