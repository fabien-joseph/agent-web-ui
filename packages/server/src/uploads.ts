import { randomUUID } from 'node:crypto';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import {
  IMAGE_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  type AttachmentKind,
  type FileAttachment,
} from '@agent-web-ui/shared';

/** An uploaded file and where it is kept. */
export interface StoredUpload extends FileAttachment {
  path: string;
  /** Sent in a message: it now belongs to that conversation. */
  claimed: boolean;
}

/** How long the uploads of a server that did not clean up (crash, kill) are kept. */
const STALE_MS = 7 * 24 * 60 * 60 * 1000;
/** Bytes looked at to tell text from binary. */
const SNIFF_BYTES = 64 * 1024;

/** `$XDG_CACHE_HOME/agent-web-ui/uploads`, else `~/.cache/agent-web-ui/uploads`. */
export function defaultUploadsParent(env: NodeJS.ProcessEnv = process.env): string {
  const cache = env.XDG_CACHE_HOME ?? path.join(homedir(), '.cache');
  return path.join(cache, 'agent-web-ui', 'uploads');
}

/** A file name safe to use on disk: no directories, no control characters. */
export function safeFileName(name: string): string {
  const base = path.basename(name.replaceAll('\\', '/'));
  // Control characters (and slashes) have no place in a file name.
  // eslint-disable-next-line no-control-regex
  const unsafe = /[\u0000-\u001f\u007f/]/g;
  const clean = base.replace(unsafe, '').trim().slice(0, 200);
  return clean === '' || clean === '.' || clean === '..' ? 'file' : clean;
}

/**
 * How the agent will get the file, from its content: PDF and the image types
 * agents take are sent as content, UTF-8 text in the message, anything else
 * as a link to the copy on disk.
 */
export function classify(mimeType: string, bytes: Buffer): AttachmentKind {
  if (bytes.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if ((IMAGE_MIME_TYPES as readonly string[]).includes(mimeType)) return 'image';
  const head = bytes.subarray(0, SNIFF_BYTES);
  if (head.includes(0)) return 'file';
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return 'text';
  } catch {
    return 'file';
  }
}

function mimeTypeOf(given: string, kind: AttachmentKind): string {
  if (kind === 'pdf') return 'application/pdf';
  if (given !== '') return given;
  return kind === 'text' ? 'text/plain' : 'application/octet-stream';
}

/**
 * Files uploaded to attach to messages, kept on disk in a folder of this
 * server (outside any project): the agent reads `file` attachments from
 * there, and the others are read back when the message is sent. An upload
 * not sent is removed when its tab goes away; a sent one when its
 * conversation ends; everything when the server stops.
 */
export class UploadStore {
  private readonly uploads = new Map<string, StoredUpload>();

  /** `root` is this server's own folder: it is removed by `close`. */
  constructor(readonly root: string) {}

  /** A store in a new folder under `parent` (default: the user's cache). */
  static create(parent = defaultUploadsParent()): UploadStore {
    return new UploadStore(path.join(parent, randomUUID()));
  }

  async save(id: string, name: string, mimeType: string, data: Buffer): Promise<FileAttachment> {
    if (this.uploads.has(id)) throw new Error('This file was already uploaded');
    if (data.length > MAX_ATTACHMENT_BYTES) {
      throw new Error(`${name} is larger than ${String(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB`);
    }
    const fileName = safeFileName(name);
    const kind = classify(mimeType, data);
    const dir = path.join(this.root, id);
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, fileName);
    await writeFile(file, data, { mode: 0o600 });
    const upload: StoredUpload = {
      id,
      name: fileName,
      mimeType: mimeTypeOf(mimeType, kind),
      size: data.length,
      kind,
      path: file,
      claimed: false,
    };
    this.uploads.set(id, upload);
    return attachmentOf(upload);
  }

  get(id: string): StoredUpload | undefined {
    return this.uploads.get(id);
  }

  claim(id: string): void {
    const upload = this.uploads.get(id);
    if (upload) upload.claimed = true;
  }

  /** Removes uploads; with `unclaimedOnly`, only those not sent yet. */
  async remove(ids: Iterable<string>, unclaimedOnly = false): Promise<void> {
    const removing: Promise<void>[] = [];
    for (const id of ids) {
      const upload = this.uploads.get(id);
      if (!upload || (unclaimedOnly && upload.claimed)) continue;
      this.uploads.delete(id);
      removing.push(rm(path.dirname(upload.path), { recursive: true, force: true }));
    }
    await Promise.all(removing);
  }

  /** Removes the folders other servers left behind more than a week ago. */
  async pruneStale(now = Date.now()): Promise<void> {
    const parent = path.dirname(this.root);
    const entries = await readdir(parent).catch(() => []);
    await Promise.all(
      entries.map(async (entry) => {
        const dir = path.join(parent, entry);
        if (dir === this.root) return;
        const info = await stat(dir).catch(() => null);
        if (info?.isDirectory() && now - info.mtimeMs > STALE_MS) {
          await rm(dir, { recursive: true, force: true });
        }
      }),
    );
  }

  /** Removes every upload of this server. */
  async close(): Promise<void> {
    this.uploads.clear();
    await rm(this.root, { recursive: true, force: true });
  }
}

/** What the browser sees of an upload: not where it is kept. */
export function attachmentOf(upload: StoredUpload): FileAttachment {
  const { id, name, mimeType, size, kind } = upload;
  return { id, name, mimeType, size, kind };
}
