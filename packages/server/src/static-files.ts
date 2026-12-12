import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/** Resolves a URL path inside root, or returns null if it escapes root. */
export function resolveStaticPath(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0] ?? '/');
  } catch {
    return null;
  }
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const resolved = path.resolve(root, relative);
  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
  return resolved.startsWith(rootWithSep) ? resolved : null;
}

/**
 * What the page may load. Agent output is untrusted (prompt injection): an
 * image or link in a reply must not reach another site, e.g. to leak data in
 * its URL. Images: this origin, data: and blob: (attachments) only. Scripts:
 * this origin only. Connections: this origin (the WebSocket) only. Inline
 * styles stay allowed (React style attributes).
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Serves files from root; unknown paths fall back to index.html (SPA). */
export function createStaticHandler(root: string) {
  const absoluteRoot = path.resolve(root);

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return;
    }
    const filePath = resolveStaticPath(absoluteRoot, req.url ?? '/');
    if (filePath === null) {
      res.writeHead(400).end();
      return;
    }
    const target = (await isFile(filePath)) ? filePath : path.join(absoluteRoot, 'index.html');
    if (!(await isFile(target))) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Web UI not built');
      return;
    }
    res.writeHead(200, {
      'content-type': MIME_TYPES[path.extname(target)] ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
      'content-security-policy': CONTENT_SECURITY_POLICY,
      'referrer-policy': 'no-referrer',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    // A read error (e.g. the file removed by a rebuild meanwhile) must not
    // crash the server: pipeline destroys both streams instead.
    pipeline(createReadStream(target), res, () => undefined);
  };
}

async function isFile(filePath: string): Promise<boolean> {
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}
