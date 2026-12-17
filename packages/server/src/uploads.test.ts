import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MAX_ATTACHMENT_BYTES } from '@agent-web-ui/shared';
import { describe, expect, it } from 'vitest';
import { classify, defaultUploadsParent, safeFileName, UploadStore } from './uploads.js';

const ID = '3b241101-e2bb-4255-8caf-4136c566a962';
const parent = () => mkdtempSync(path.join(tmpdir(), 'uploads-test-'));

describe('classify', () => {
  it('tells PDF, images, text and other files apart from their content', () => {
    expect(classify('', Buffer.from('%PDF-1.4\n…'))).toBe('pdf');
    expect(classify('image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe('image');
    expect(classify('', Buffer.from('# Notes\nété ✓\n'))).toBe('text');
    expect(classify('application/json', Buffer.from('{"a":1}'))).toBe('text');
    expect(classify('', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]))).toBe('file');
    // Not UTF-8 (Latin-1 "é"): not sent as text.
    expect(classify('text/plain', Buffer.from([0x63, 0x61, 0x66, 0xe9]))).toBe('file');
  });
});

describe('safeFileName', () => {
  it('keeps the base name only, without control characters', () => {
    expect(safeFileName('../../etc/passwd')).toBe('passwd');
    expect(safeFileName('C:\\Users\\me\\Report 2026.pdf')).toBe('Report 2026.pdf');
    expect(safeFileName('a\u0000b\nc.md')).toBe('abc.md');
    expect(safeFileName('..')).toBe('file');
  });
});

describe('defaultUploadsParent', () => {
  it('uses the XDG cache, else ~/.cache', () => {
    expect(defaultUploadsParent({ XDG_CACHE_HOME: '/c' })).toBe('/c/agent-web-ui/uploads');
    expect(defaultUploadsParent({})).toMatch(/\.cache\/agent-web-ui\/uploads$/);
  });
});

describe('UploadStore', () => {
  it('keeps a file in its own folder and describes it', async () => {
    const store = UploadStore.create(parent());
    const attachment = await store.save(ID, 'notes.md', '', Buffer.from('# hi'));
    expect(attachment).toEqual({
      id: ID,
      name: 'notes.md',
      mimeType: 'text/plain',
      size: 4,
      kind: 'text',
    });
    const stored = store.get(ID);
    expect(stored?.path).toBe(path.join(store.root, ID, 'notes.md'));
    expect(readFileSync(stored?.path ?? '', 'utf8')).toBe('# hi');
    await expect(store.save(ID, 'again.md', '', Buffer.from('x'))).rejects.toThrow('already');
  });

  it('refuses files over the limit', async () => {
    const store = UploadStore.create(parent());
    await expect(
      store.save(ID, 'big.bin', '', Buffer.alloc(MAX_ATTACHMENT_BYTES + 1)),
    ).rejects.toThrow('larger than 25 MB');
    expect(store.get(ID)).toBeUndefined();
  });

  it('removes unsent files only when asked, and everything on close', async () => {
    const store = UploadStore.create(parent());
    const other = '6f1d5a2e-1c3b-4c1a-9a1e-1f2e3d4c5b6a';
    await store.save(ID, 'a.txt', '', Buffer.from('a'));
    await store.save(other, 'b.txt', '', Buffer.from('b'));
    store.claim(ID);
    await store.remove([ID, other], true);
    expect(store.get(ID)).toBeDefined();
    expect(store.get(other)).toBeUndefined();
    await store.remove([ID]);
    expect(store.get(ID)).toBeUndefined();
    await store.save(other, 'c.txt', '', Buffer.from('c'));
    await store.close();
    expect(existsSync(store.root)).toBe(false);
  });

  it('prunes folders other servers left more than a week ago', async () => {
    const dir = parent();
    const old = path.join(dir, 'old');
    const recent = path.join(dir, 'recent');
    mkdirSync(old);
    mkdirSync(recent);
    const weekAgo = (Date.now() - 8 * 24 * 3600 * 1000) / 1000;
    utimesSync(old, weekAgo, weekAgo);
    await UploadStore.create(dir).pruneStale();
    expect(existsSync(old)).toBe(false);
    expect(existsSync(recent)).toBe(true);
  });
});
