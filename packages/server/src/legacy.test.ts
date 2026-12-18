import { mkdirSync, mkdtempSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { migrateOldFolders } from './legacy.js';

describe('migrateOldFolders', () => {
  it('moves the old config and data folders, and links the old data path', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'omniscient-legacy-'));
    const env = {
      XDG_CONFIG_HOME: path.join(root, 'config'),
      XDG_DATA_HOME: path.join(root, 'data'),
    };
    mkdirSync(path.join(root, 'config', 'agent-web-ui'), { recursive: true });
    writeFileSync(path.join(root, 'config', 'agent-web-ui', 'templates.json'), '{"version":1}');
    mkdirSync(path.join(root, 'data', 'agent-web-ui', 'notes', 'bugs'), { recursive: true });
    writeFileSync(path.join(root, 'data', 'agent-web-ui', 'notes', 'bugs', 'bug-1.md'), 'notes');

    expect(migrateOldFolders(env)).toHaveLength(2);
    expect(readFileSync(path.join(root, 'config', 'omniscient', 'templates.json'), 'utf8')).toBe(
      '{"version":1}',
    );
    expect(
      readFileSync(path.join(root, 'data', 'omniscient', 'notes', 'bugs', 'bug-1.md'), 'utf8'),
    ).toBe('notes');
    // A conversation started before still finds its notes by the old path.
    expect(readlinkSync(path.join(root, 'data', 'agent-web-ui'))).toBe(
      path.join(root, 'data', 'omniscient'),
    );
    expect(
      readFileSync(path.join(root, 'data', 'agent-web-ui', 'notes', 'bugs', 'bug-1.md'), 'utf8'),
    ).toBe('notes');

    // Once only.
    expect(migrateOldFolders(env)).toEqual([]);
  });

  it('leaves both alone when the new folders already exist', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'omniscient-legacy-'));
    const env = { XDG_CONFIG_HOME: root, XDG_DATA_HOME: path.join(root, 'none') };
    mkdirSync(path.join(root, 'agent-web-ui'));
    mkdirSync(path.join(root, 'omniscient'));
    expect(migrateOldFolders(env)).toEqual([]);
  });
});
