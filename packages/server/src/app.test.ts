import http from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AgentEvent, ServerMessage, TokenPricing } from '@agent-web-ui/shared';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp, type App, type AppOptions } from './app.js';
import type { Config } from './config.js';

const MOCK_AGENT = fileURLToPath(new URL('../../mock-agent/dist/bin.js', import.meta.url));

const apps: App[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function startApp(agentArgs: string[] = [MOCK_AGENT], options: Partial<AppOptions> = {}) {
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
  const app = createApp(config, { log: () => undefined, ...options });
  apps.push(app);
  const port = await app.listen();
  return { app, port };
}

/** Opens a WebSocket and records every server message. */
function connect(
  port: number,
  origin = `http://127.0.0.1:${String(port)}`,
  conversationId?: string,
) {
  const query = conversationId === undefined ? '' : `?conversation=${conversationId}`;
  const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/ws${query}`, { origin });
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
  /** The next agent event of this type; other agent events are skipped. */
  const nextEvent = async <T extends AgentEvent['type']>(type: T) => {
    for (;;) {
      const { event } = await next('agent_event');
      if (event.type === type) return event as Extract<AgentEvent, { type: T }>;
    }
  };
  return { ws, messages, next, nextEvent, send };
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
    await client.nextEvent('settings_update');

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

  it('adds the model prices to the settings once they are loaded', async () => {
    let loaded!: (prices: Map<string, TokenPricing>) => void;
    const { port } = await startApp([MOCK_AGENT], {
      loadModelPrices: () =>
        new Promise((resolve) => {
          loaded = resolve;
        }),
    });
    const client = connect(port);
    const ready = await client.next('session_ready');
    expect(ready.settings.find((s) => s.id === 'model')?.options[1]).not.toHaveProperty('pricing');

    loaded(new Map([['mock-smart', { input: 200, output: 1000 }]]));
    const update = await client.nextEvent('settings_update');
    const model = update.settings.find((s) => s.id === 'model');
    expect(model?.options.find((o) => o.value === 'mock-smart')?.pricing).toEqual({
      input: 200,
      output: 1000,
    });

    // A tab opened later gets the prices with the first message.
    const second = connect(port);
    const again = await second.next('session_ready');
    expect(
      again.settings.find((s) => s.id === 'model')?.options.find((o) => o.value === 'mock-smart')
        ?.pricing,
    ).toEqual({ input: 200, output: 1000 });
    client.ws.close();
    second.ws.close();
  });

  it('sends images to the agent and echoes them', async () => {
    const { port } = await startApp();
    const client = connect(port);
    const ready = await client.next('session_ready');
    expect(ready.capabilities).toEqual({ images: true });

    const image = { mimeType: 'image/png' as const, data: 'iVBORw0KGgo=' };
    client.send({ type: 'prompt', text: '', images: [image] });
    await expect(client.next('user_prompt')).resolves.toEqual({
      type: 'user_prompt',
      text: '',
      images: [image],
    });
    await client.next('turn_end');
    const text = client.messages
      .map((m) =>
        m.type === 'agent_event' && m.event.type === 'message_chunk' ? m.event.text : '',
      )
      .join('');
    expect(text).toContain('I received 1 image(s): image/png, 9 bytes.');
    client.ws.close();
  });

  it('refuses images when the agent does not accept them', async () => {
    process.env.MOCK_AGENT_IMAGES = '0';
    try {
      const { port } = await startApp();
      const client = connect(port);
      const ready = await client.next('session_ready');
      expect(ready.capabilities).toEqual({ images: false });
      client.send({
        type: 'prompt',
        text: 'look',
        images: [{ mimeType: 'image/png', data: 'iVBORw0KGgo=' }],
      });
      await expect(client.next('turn_error')).resolves.toMatchObject({
        message: 'This agent does not accept images',
      });
      client.ws.close();
    } finally {
      delete process.env.MOCK_AGENT_IMAGES;
    }
  });

  it('offers only safe commands and refuses the unsafe ones', async () => {
    const { port } = await startApp();
    const client = connect(port);
    await client.next('session_ready');
    const update = await client.nextEvent('commands_update');
    expect(update.commands.map((c) => c.name)).toEqual(['usage', 'review', 'compact']);

    client.send({ type: 'prompt', text: '/allow-all on' });
    await expect(client.next('turn_error')).resolves.toMatchObject({
      message: '/allow-all is disabled here: it would let the agent act without asking.',
    });
    expect(client.messages.some((m) => m.type === 'user_prompt')).toBe(false);

    client.send({ type: 'prompt', text: '/usage' });
    await client.next('turn_end');
    client.ws.close();
  });

  it('keeps only the latest plan in the history', async () => {
    const { port } = await startApp();
    const first = connect(port);
    const { conversationId } = await first.next('session_ready');
    first.send({ type: 'prompt', text: 'todo' });
    await first.next('turn_end');
    const live = first.messages.filter((m) => m.type === 'agent_event' && m.event.type === 'plan');
    expect(live).toHaveLength(4);
    first.ws.close();

    const second = connect(port, undefined, conversationId);
    await second.next('turn_end');
    const replayed = second.messages.filter(
      (m) => m.type === 'agent_event' && m.event.type === 'plan',
    );
    expect(replayed).toEqual([live.at(-1)]);
    second.ws.close();
  });

  it('resumes a conversation with its history after a reconnection', async () => {
    const { port } = await startApp();
    const first = connect(port);
    const { conversationId } = await first.next('session_ready');
    first.send({ type: 'prompt', text: 'hello' });
    await first.next('turn_end');
    first.ws.close();

    const second = connect(port, undefined, conversationId);
    await expect(second.next('session_ready')).resolves.toMatchObject({ conversationId });
    await expect(second.next('user_prompt')).resolves.toEqual({
      type: 'user_prompt',
      text: 'hello',
    });
    await second.next('turn_end');
    const chunks = second.messages.filter(
      (m) => m.type === 'agent_event' && m.event.type === 'message_chunk',
    );
    expect(
      second.messages.filter((m) => m.type === 'agent_event' && m.event.type === 'usage_update'),
    ).toHaveLength(1);
    // Chunks of one message are merged in the history.
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({
      event: {
        type: 'message_chunk',
        text: expect.stringContaining('You said: **hello**') as string,
      },
    });
    second.ws.close();
  });

  it('starts a new conversation for an unknown id', async () => {
    const { port } = await startApp();
    const client = connect(port, undefined, 'unknown');
    const ready = await client.next('session_ready');
    expect(ready.conversationId).not.toBe('unknown');
    client.ws.close();
  });

  it('keeps a permission request waiting while no tab is connected', async () => {
    const { port } = await startApp();
    const first = connect(port);
    const { conversationId } = await first.next('session_ready');
    first.send({ type: 'prompt', text: 'permission' });
    await first.next('permission_request');
    first.ws.close();

    const second = connect(port, undefined, conversationId);
    await second.next('session_ready');
    const request = await second.next('permission_request');
    second.send({
      type: 'permission_response',
      requestId: request.requestId,
      optionId: 'allow-once',
    });
    await expect(second.next('permission_answered')).resolves.toMatchObject({
      requestId: request.requestId,
      optionId: 'allow-once',
    });
    await expect(second.next('turn_end')).resolves.toMatchObject({ stopReason: 'end_turn' });
    expect(second.messages.some((m) => m.type === 'permission_dismissed')).toBe(false);
    second.ws.close();
  });

  it('moves a conversation opened in a second tab', async () => {
    const { port } = await startApp();
    const first = connect(port);
    const { conversationId } = await first.next('session_ready');
    const second = connect(port, undefined, conversationId);
    await second.next('session_ready');
    await expect(first.next('fatal_error')).resolves.toMatchObject({
      message: 'This conversation was opened in another tab.',
    });
    second.ws.close();
  });

  it('ends the conversation and starts another on new_conversation', async () => {
    const { port } = await startApp();
    const client = connect(port);
    const first = await client.next('session_ready');
    client.send({ type: 'new_conversation' });
    const second = await client.next('session_ready');
    expect(second.conversationId).not.toBe(first.conversationId);
    expect(second.sessionId).not.toBe(first.sessionId);
    client.ws.close();

    // The ended conversation cannot be resumed.
    const again = connect(port, undefined, first.conversationId);
    await expect(again.next('session_ready')).resolves.not.toMatchObject({
      conversationId: first.conversationId,
    });
    again.ws.close();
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
