import { existsSync, lstatSync, renameSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

/** The app's name before it became Omniscient (2026-12-18), as in its folders. */
const OLD_NAME = 'agent-web-ui';
const NEW_NAME = 'omniscient';

/**
 * Moves what the app kept under its old name to the new folders, once:
 * the templates (`~/.config/agent-web-ui`) and the notes of conversations
 * started from them (`~/.local/share/agent-web-ui`). The old data folder
 * becomes a link to the new one, because conversations already started
 * name their notes file by its old path in their first message. Uploads
 * (`~/.cache`) are temporary: the old folder is left alone. Returns what
 * was done, for the log; a failure is reported and the app goes on.
 */
export function migrateOldFolders(env: NodeJS.ProcessEnv = process.env): string[] {
  const home = homedir();
  const homes = [
    { root: env.XDG_CONFIG_HOME ?? path.join(home, '.config'), link: false },
    { root: env.XDG_DATA_HOME ?? path.join(home, '.local', 'share'), link: true },
  ];
  const done: string[] = [];
  for (const { root, link } of homes) {
    const from = path.join(root, OLD_NAME);
    const to = path.join(root, NEW_NAME);
    try {
      if (!existsSync(from) || lstatSync(from).isSymbolicLink() || existsSync(to)) continue;
      renameSync(from, to);
      if (link) symlinkSync(to, from, 'dir');
      done.push(`moved ${from} to ${to}${link ? ' (the old path links to it)' : ''}`);
    } catch (error) {
      done.push(
        `could not move ${from} to ${to}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  return done;
}
