import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { expandPath, listDirectories, resolveDirectory } from './directories.js';

function tree(): string {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'agent-web-ui-dirs-')));
  mkdirSync(path.join(root, 'beta'));
  mkdirSync(path.join(root, 'alpha'));
  mkdirSync(path.join(root, '.hidden'));
  writeFileSync(path.join(root, 'file.txt'), 'x');
  symlinkSync(path.join(root, 'alpha'), path.join(root, 'link-to-alpha'));
  symlinkSync(path.join(root, 'file.txt'), path.join(root, 'link-to-file'));
  return root;
}

describe('expandPath', () => {
  it('expands ~ and resolves relative paths', () => {
    expect(expandPath('~', '/base', '/home/me')).toBe('/home/me');
    expect(expandPath('~/dev', '/base', '/home/me')).toBe('/home/me/dev');
    expect(expandPath(' project ', '/base', '/home/me')).toBe('/base/project');
    expect(expandPath('/abs/../x', '/base', '/home/me')).toBe('/x');
  });
});

describe('resolveDirectory', () => {
  it('returns the real path of a directory', async () => {
    const root = tree();
    await expect(resolveDirectory('link-to-alpha', root)).resolves.toBe(path.join(root, 'alpha'));
  });

  it('refuses missing paths and files', async () => {
    const root = tree();
    await expect(resolveDirectory('nope', root)).rejects.toThrow(/No such directory/);
    await expect(resolveDirectory('file.txt', root)).rejects.toThrow(/Not a directory/);
  });
});

describe('listDirectories', () => {
  it('lists directories and links to directories, sorted, hidden on request', async () => {
    const root = tree();
    await expect(listDirectories(root, false)).resolves.toEqual(['alpha', 'beta', 'link-to-alpha']);
    await expect(listDirectories(root, true)).resolves.toEqual([
      '.hidden',
      'alpha',
      'beta',
      'link-to-alpha',
    ]);
  });
});
