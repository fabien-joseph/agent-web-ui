import http from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ServerMessage } from '@agent-web-ui/shared';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp, type App } from './app.js';
import type { Config } from './config.js';

const MOCK_AGENT = fileURLToPath(new URL('../../mock-agent/dist/bin.js', import.meta.url));

const apps: App[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function startApp(agentArgs: string[] = [MOCK_AGENT]) {
  const webRoot = mkdtempSync(path.join(tmpdir(), 'agent-web-ui-test-'));
  writeFileSync(path.join(webRoot, 'index.html'), '<h1>test</h1>');
  const config: Config = {
    host: '127.0.0.1',
    port: 0,
    agent: { command: process.execPath, args: agentArgs },
    cwd: process.cwd(),
    webRoot,
    extraOrigins: [],
    debug: false,
  };
  process.env.MOCK_AGENT_DELAY_MS = '0';
  const app = createApp(config, { log: () => undefined });
  apps.push(app);
  const port = await app.listen();
  return { app, port };
}

/** Opens a WebSocket and records every server message. */
function connect(port: number, origin = `http://127.0.0.1:${String(port)}`) {
  const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/ws`, { origin });
  const messages: ServerMessage[] = [];
  const waiters: {
    predicate: (m: ServerMessage) => boolean;
    resolve: (m: ServerMessage) => void;
  }[] = [];
  ws.on('message', (data: Buffer) => {
    const message = JSON.parse(data.toString('utf8')) as ServerMessage;
    messages.push(message);
    for (const waiter of [...waiters]) {
      if (waiter.predicate(message)) {
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter.resolve(message);
      }
    }
  });
  const next = <T extends ServerMessage['type']>(type: T) =>
    new Promise<Extract<ServerMessage, { type: T }>>((resolve) => {
      const found = messages.find((m) => m.type === type);
      if (found) {
        messages.splice(messages.indexOf(found), 1);
        resolve(found as Extract<ServerMessage, { type: T }>);
        return;
      }
      waiters.push({
        predicate: (m) => m.type === type,
        resolve: (m) => {
          messages.splice(messages.indexOf(m), 1);
          resolve(m as Extract<ServerMessage, { type: T }>);
        },
      });
    });
  const send = (message: unknown) => {
    ws.send(JSON.stringify(message));
  };
  return { ws, messages, next, send };
}

describe('server (with the mock agent)', () => {
  it('opens a session and streams a turn', async () => {
    const { port } = await startApp();
    const client = connect(port);

    const ready = await client.next('session_ready');
    expect(ready.agent).toEqual({ name: 'mock-agent', version: '0.0.0' });
    expect(ready.cwd).toBe(process.cwd());

    client.send({ type: 'prompt', text: 'hello' });
    await expect(client.next('turn_end')).resolves.toEqual({
      type: 'turn_end',
      stopReason: 'end_turn',
    });
    const text = client.messages
      .map((m) =>
        m.type === 'agent_event' && m.event.type === 'message_chunk' ? m.event.text : '',
      )
      .join('');
    expect(text).toContain('You said: **hello**');
    client.ws.close();
  });

  it('sends the settings and changes them on request', async () => {
    const { port } = await startApp();
    const client = connect(port);

    const ready = await client.next('session_ready');
    expect(ready.settings.map((s) => s.id)).toEqual(['mode', 'model']);

    client.send({ type: 'set_setting', settingId: 'model', value: 'mock-smart' });
    const update = await client.next('agent_event');
    expect(update.event).toMatchObject({ type: 'settings_update' });

    client.send({ type: 'set_setting', settingId: 'allow_all', value: 'on' });
    await expect(client.next('setting_error')).resolves.toMatchObject({
      message: 'Setting "allow_all" cannot be set to "on"',
    });

    client.send({ type: 'prompt', text: 'slow' });
    client.send({ type: 'set_setting', settingId: 'model', value: 'mock-fast' });
    await expect(client.next('setting_error')).resolves.toMatchObject({
      message: 'Settings cannot change during a turn',
    });
    client.ws.close();
  });

  it('relays a permission request and the answer', async () => {
    const { port } = await startApp();
    const client = connect(port);
    await client.next('session_ready');

    client.send({ type: 'prompt', text: 'permission' });
    const request = await client.next('permission_request');
    expect(request.request.options.map((o) => o.label)).toEqual([
      'Allow',
      'Always allow',
      'Reject',
    ]);

    client.send({
      type: 'permission_response',
      requestId: request.requestId,
      optionId: 'reject-once',
    });
    await expect(client.next('turn_end')).resolves.toMatchObject({ stopReason: 'end_turn' });
    expect(client.messages).toContainEqual({
      type: 'agent_event',
      event: { type: 'tool_call_update', toolCall: { id: 'mock-tool-1', status: 'failed' } },
    });
    client.ws.close();
  });

  it('dismisses a pending permission request when the turn is cancelled', async () => {
    const { port } = await startApp();
    const client = connect(port);
    await client.next('session_ready');

    client.send({ type: 'prompt', text: 'permission' });
    const request = await client.next('permission_request');
    client.send({ type: 'cancel' });

    await expect(client.next('permission_dismissed')).resolves.toEqual({
      type: 'permission_dismissed',
      requestId: request.requestId,
    });
    await expect(client.next('turn_end')).resolves.toMatchObject({ stopReason: 'cancelled' });
    client.ws.close();
  });

  it('reports a failed turn and keeps the session usable', async () => {
    const { port } = await startApp();
    const client = connect(port);
    await client.next('session_ready');

    client.send({ type: 'prompt', text: 'error' });
    await expect(client.next('turn_error')).resolves.toMatchObject({
      message: expect.stringContaining('scenario "error"') as unknown,
    });
    client.send({ type: 'prompt', text: 'again' });
    await expect(client.next('turn_end')).resolves.toMatchObject({ stopReason: 'end_turn' });
    client.ws.close();
  });

  it('rejects invalid messages', async () => {
    const { port } = await startApp();
    const client = connect(port);
    await client.next('session_ready');
    client.send({ type: 'shutdown' });
    await expect(client.next('turn_error')).resolves.toEqual({
      type: 'turn_error',
      message: 'Invalid message',
    });
    client.ws.close();
  });

  it('sends a fatal error when the agent crashes', async () => {
    const { port } = await startApp();
    const client = connect(port);
    await client.next('session_ready');
    client.send({ type: 'prompt', text: 'crash' });
    await expect(client.next('fatal_error')).resolves.toMatchObject({
      message: expect.stringContaining('The agent exited') as unknown,
    });
  });

  it('sends a fatal error when the agent cannot start', async () => {
    const { port } = await startApp(['-e', 'process.exit(2)']);
    const client = connect(port);
    await expect(client.next('fatal_error')).resolves.toMatchObject({ type: 'fatal_error' });
  });

  it('rejects WebSocket upgrades from a foreign origin', async () => {
    const { port } = await startApp();
    const client = connect(port, 'https://evil.example');
    const status = await new Promise<number | undefined>((resolve) => {
      client.ws.on('unexpected-response', (_req, res) => {
        resolve(res.statusCode);
      });
      client.ws.on('error', () => {
        resolve(undefined);
      });
    });
    expect(status).toBe(403);
  });

  it('rejects HTTP requests with a foreign Host header', async () => {
    const { port } = await startApp();
    const statusFor = (host: string) =>
      new Promise<number | undefined>((resolve, reject) => {
        http
          .get({ host: '127.0.0.1', port, path: '/', headers: { host } }, (res) => {
            res.resume();
            resolve(res.statusCode);
          })
          .on('error', reject);
      });
    expect(await statusFor(`127.0.0.1:${String(port)}`)).toBe(200);
    expect(await statusFor(`localhost:${String(port)}`)).toBe(200);
    expect(await statusFor(`evil.example:${String(port)}`)).toBe(403);
  });
});
