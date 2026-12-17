import { spawn } from 'node:child_process';

/**
 * Copilot CLI publishes some data (model prices, the account's quotas) only
 * through its own, experimental SDK protocol (`copilot --headless --stdio`),
 * not through ACP. This starts that mode, makes read-only calls (no session,
 * no tool), and stops it.
 */

const TIMEOUT_MS = 30_000;

export interface HeadlessOptions {
  command: string;
  /** Arguments that start the headless SDK server (default `--headless --stdio`). */
  args?: string[];
  cwd: string;
  timeoutMs?: number;
  debug?: (line: string) => void;
}

/** A call: resolves to the result, or undefined when the method fails. */
export type HeadlessCall = (method: string, params?: object) => Promise<unknown>;

/**
 * Starts the headless mode, runs `use`, then stops it. Rejects if the
 * process cannot start, exits, or takes longer than the timeout.
 */
export async function withCopilotHeadless<T>(
  options: HeadlessOptions,
  use: (call: HeadlessCall) => Promise<T>,
): Promise<T> {
  const child = spawn(options.command, options.args ?? ['--headless', '--stdio'], {
    cwd: options.cwd,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const pending = new Map<number, (result: unknown) => void>();
  let nextId = 1;
  let buffer = Buffer.alloc(0);
  let timer: NodeJS.Timeout | undefined;

  const failed = new Promise<never>((_, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => {
      reject(new Error(`exited with code ${String(code)}`));
    });
    timer = setTimeout(() => {
      reject(new Error('timed out'));
    }, options.timeoutMs ?? TIMEOUT_MS);
    timer.unref();
  });

  // A dead child (EPIPE…) must not crash the server: `failed` reports it.
  child.stdin.on('error', () => undefined);
  child.stdout.on('error', () => undefined);
  // vscode-jsonrpc framing: "Content-Length: N\r\n\r\n" then N bytes of JSON.
  child.stdout.on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      const headerEnd = buffer.indexOf('\r\n\r\n');
      if (headerEnd < 0) return;
      const match = /Content-Length:\s*(\d+)/i.exec(buffer.subarray(0, headerEnd).toString());
      if (!match) {
        buffer = Buffer.alloc(0);
        return;
      }
      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (buffer.length < start + length) return;
      const body = buffer.subarray(start, start + length).toString();
      buffer = buffer.subarray(start + length);
      try {
        const message = JSON.parse(body) as { id?: unknown; result?: unknown; error?: unknown };
        if (typeof message.id === 'number') {
          pending.get(message.id)?.(message.error === undefined ? message.result : undefined);
          pending.delete(message.id);
        }
      } catch {
        // Not JSON: ignore.
      }
    }
  });

  const call: HeadlessCall = (method, params = {}) =>
    Promise.race([
      new Promise<unknown>((resolve) => {
        const id = nextId++;
        pending.set(id, resolve);
        const body = JSON.stringify({ jsonrpc: '2.0', id, method, params });
        child.stdin.write(`Content-Length: ${String(Buffer.byteLength(body))}\r\n\r\n${body}`);
      }),
      failed,
    ]);

  try {
    return await use(call);
  } finally {
    clearTimeout(timer);
    failed.catch(() => undefined);
    child.stdin.end();
    child.kill();
  }
}
