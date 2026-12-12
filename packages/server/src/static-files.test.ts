import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveStaticPath } from './static-files.js';

const root = path.resolve('/srv/web');

describe('resolveStaticPath', () => {
  it('maps / to index.html', () => {
    expect(resolveStaticPath(root, '/')).toBe(path.join(root, 'index.html'));
  });

  it('resolves files inside the root and ignores the query string', () => {
    expect(resolveStaticPath(root, '/assets/app.js?v=1')).toBe(path.join(root, 'assets/app.js'));
  });

  it('rejects paths escaping the root', () => {
    expect(resolveStaticPath(root, '/../secret')).toBeNull();
    expect(resolveStaticPath(root, '/%2e%2e/secret')).toBeNull();
  });

  it('rejects malformed encodings', () => {
    expect(resolveStaticPath(root, '/%E0%A4%A')).toBeNull();
  });
});
