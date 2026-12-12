import { execFile } from 'node:child_process';
import { readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

/** Most files one search returns. */
export const MAX_FILE_RESULTS = 50;
/** Most files listed from one directory (bigger trees are cut). */
const MAX_LISTED_FILES = 50_000;
/** A directory's listing is reused for this long. */
const CACHE_MS = 10_000;
const SKIPPED_DIRECTORIES = new Set(['.git', 'node_modules', 'dist', 'build', 'target', '.venv']);

const cache = new Map<string, { at: number; files: Promise<string[]> }>();

/**
 * The files under `root`, relative, with '/' separators. In a git
 * repository: tracked and untracked files, without ignored ones. Elsewhere:
 * a walk that skips hidden and build directories.
 */
export function listFiles(root: string): Promise<string[]> {
  const cached = cache.get(root);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.files;
  const files = gitFiles(root).catch(() => walk(root));
  cache.set(root, { at: Date.now(), files });
  files.catch(() => cache.delete(root));
  return files;
}

function gitFiles(root: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
      { cwd: root, maxBuffer: 64 * 1024 * 1024, timeout: 10_000 },
      (error, stdout) => {
        if (error) {
          reject(new Error(error.message));
          return;
        }
        const files = [...new Set(stdout.split('\0').filter((f) => f !== ''))];
        resolve(files.slice(0, MAX_LISTED_FILES));
      },
    );
  });
}

async function walk(root: string): Promise<string[]> {
  const files: string[] = [];
  const pending = [''];
  while (pending.length > 0 && files.length < MAX_LISTED_FILES) {
    const dir = pending.shift() ?? '';
    const entries = await readdir(path.join(root, dir), { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const relative = dir === '' ? entry.name : `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.') && !SKIPPED_DIRECTORIES.has(entry.name)) {
          pending.push(relative);
        }
      } else if (entry.isFile()) {
        files.push(relative);
      }
    }
  }
  return files.slice(0, MAX_LISTED_FILES);
}

/**
 * Files matching `query`, best first: the query's words must all appear in
 * the path (case-insensitive); a match in the file name ranks higher, then
 * shorter paths.
 */
export function searchFiles(files: readonly string[], query: string): string[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w !== '');
  const scored: { file: string; score: number }[] = [];
  for (const file of files) {
    const lower = file.toLowerCase();
    if (!words.every((w) => lower.includes(w))) continue;
    const name = lower.slice(lower.lastIndexOf('/') + 1);
    let score = file.length;
    for (const word of words) {
      if (name.startsWith(word)) score -= 1000;
      else if (name.includes(word)) score -= 500;
    }
    scored.push({ file, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.file.localeCompare(b.file))
    .slice(0, MAX_FILE_RESULTS)
    .map((s) => s.file);
}

/**
 * The absolute real path of `relative` if it is a file inside `root`
 * (symbolic links leading outside are refused), or null.
 */
export async function resolveFileInside(root: string, relative: string): Promise<string | null> {
  try {
    const realRoot = await realpath(root);
    const real = await realpath(path.resolve(realRoot, relative));
    const rel = path.relative(realRoot, real);
    // Works for a root of "/" too (no "//" prefix to match).
    const inside =
      rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
    return inside && (await stat(real)).isFile() ? real : null;
  } catch {
    return null;
  }
}
