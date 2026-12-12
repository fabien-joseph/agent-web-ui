import { readdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

/** Most directory names returned by one listing. */
export const MAX_DIRECTORY_ENTRIES = 200;

/** Expands a leading `~` and makes the path absolute (relative to `base`). */
export function expandPath(input: string, base: string, home = homedir()): string {
  const trimmed = input.trim();
  const expanded =
    trimmed === '~' ? home : trimmed.startsWith('~/') ? path.join(home, trimmed.slice(2)) : trimmed;
  return path.resolve(base, expanded);
}

/** The real path of an existing directory; throws a readable error otherwise. */
export async function resolveDirectory(input: string, base: string): Promise<string> {
  const absolute = expandPath(input, base);
  let real: string;
  try {
    real = await realpath(absolute);
  } catch {
    throw new Error(`No such directory: ${absolute}`);
  }
  if (!(await stat(real)).isDirectory()) throw new Error(`Not a directory: ${absolute}`);
  return real;
}

/**
 * Names of the subdirectories of `dir` (symbolic links to directories
 * included), sorted; hidden ones only when `hidden` is set.
 */
export async function listDirectories(dir: string, hidden: boolean): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const names: string[] = [];
  for (const entry of entries) {
    if (!hidden && entry.name.startsWith('.')) continue;
    if (entry.isDirectory()) {
      names.push(entry.name);
    } else if (entry.isSymbolicLink()) {
      const target = await stat(path.join(dir, entry.name)).catch(() => null);
      if (target?.isDirectory()) names.push(entry.name);
    }
  }
  return names.sort((a, b) => a.localeCompare(b)).slice(0, MAX_DIRECTORY_ENTRIES);
}
