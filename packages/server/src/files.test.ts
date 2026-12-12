import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { listFiles, resolveFileInside, searchFiles } from './files.js';

function tree(): string {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'agent-web-ui-files-')));
  mkdirSync(path.join(root, 'src/components'), { recursive: true });
  mkdirSync(path.join(root, 'node_modules/lib'), { recursive: true });
  mkdirSync(path.join(root, '.cache'));
  writeFileSync(path.join(root, 'README.md'), '');
  writeFileSync(path.join(root, 'src/app.ts'), '');
  writeFileSync(path.join(root, 'src/components/Button.tsx'), '');
  writeFileSync(path.join(root, 'node_modules/lib/index.js'), '');
  writeFileSync(path.join(root, '.cache/x'), '');
  return root;
}

describe('listFiles', () => {
  it('walks a directory, skipping hidden and dependency directories', async () => {
    const root = tree();
    expect((await listFiles(root)).sort()).toEqual([
      'README.md',
      'src/app.ts',
      'src/components/Button.tsx',
    ]);
  });
});

describe('searchFiles', () => {
  const files = ['src/app.ts', 'src/components/Button.tsx', 'docs/app-guide.md', 'apps/x.ts'];

  it('ranks file-name matches first, then shorter paths', () => {
    expect(searchFiles(files, 'app')).toEqual(['src/app.ts', 'docs/app-guide.md', 'apps/x.ts']);
  });

  it('needs every word, case-insensitive', () => {
    expect(searchFiles(files, 'SRC button')).toEqual(['src/components/Button.tsx']);
    expect(searchFiles(files, '')).toHaveLength(files.length);
  });
});

describe('resolveFileInside', () => {
  it('accepts files inside the root only', async () => {
    const root = tree();
    await expect(resolveFileInside(root, 'src/app.ts')).resolves.toBe(
      path.join(root, 'src/app.ts'),
    );
    await expect(resolveFileInside(root, 'src')).resolves.toBeNull();
    await expect(resolveFileInside(root, 'missing.ts')).resolves.toBeNull();
    await expect(resolveFileInside(root, '../etc/passwd')).resolves.toBeNull();
    await expect(resolveFileInside(root, '/etc/hostname')).resolves.toBeNull();
    symlinkSync('/etc/hostname', path.join(root, 'escape'));
    await expect(resolveFileInside(root, 'escape')).resolves.toBeNull();
  });

  it('works from the root directory, and for names starting with two dots', async () => {
    const root = tree();
    const file = path.join(root, 'src/app.ts');
    await expect(resolveFileInside('/', file.slice(1))).resolves.toBe(file);
    writeFileSync(path.join(root, '..notes'), '');
    await expect(resolveFileInside(root, '..notes')).resolves.toBe(path.join(root, '..notes'));
  });
});
