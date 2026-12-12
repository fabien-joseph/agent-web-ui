const KEY = 'agent-web-ui.recent-folders';
const MAX = 10;

export function readRecentFolders(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(parsed)
      ? parsed.filter((p): p is string => typeof p === 'string').slice(0, MAX)
      : [];
  } catch {
    return [];
  }
}

/** Remembers a folder a conversation ran in, most recent first. */
export function addRecentFolder(path: string): void {
  const next = [path, ...readRecentFolders().filter((p) => p !== path)].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage unavailable: the list just won't be remembered
  }
}
