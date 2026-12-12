import { fileURLToPath } from 'node:url';
import type { AgentEvent, PermissionDecision, PermissionRequest } from '@agent-web-ui/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AgentStartError,
  SettingNotAllowedError,
  startAgent,
  type AgentProcess,
  type SessionHandlers,
} from './index.js';

// Integration tests: the real mock agent, as a child process over stdio.
const MOCK_AGENT = fileURLToPath(new URL('../../../mock-agent/dist/bin.js', import.meta.url));

const agents: AgentProcess[] = [];

afterEach(async () => {
  await Promise.all(agents.splice(0).map((agent) => agent.stop()));
});

async function start(delayMs = 0, env: Record<string, string> = {}) {
  const agent = await startAgent({
    command: process.execPath,
    args: [MOCK_AGENT],
    cwd: process.cwd(),
    env: { ...process.env, MOCK_AGENT_DELAY_MS: String(delayMs), ...env },
  });
  agents.push(agent);
  return agent;
}

function recorder(
  decide: (request: PermissionRequest, signal: AbortSignal) => Promise<PermissionDecision> = () =>
    Promise.resolve(null),
) {
  const events: AgentEvent[] = [];
  const permissionRequests: PermissionRequest[] = [];
  const handlers: SessionHandlers = {
    onEvent: (event) => events.push(event),
    onPermissionRequest: (request, signal) => {
      permissionRequests.push(request);
      return decide(request, signal);
    },
  };
  const text = () =>
    events.map((event) => (event.type === 'message_chunk' ? event.text : '')).join('');
  return { handlers, events, permissionRequests, text };
}

describe('startAgent (with the mock agent)', () => {
  it('runs the initialize handshake', async () => {
    const agent = await start();
    expect(agent.info).toEqual({ name: 'mock-agent', version: '0.0.0' });
  });

  it('lists past sessions and loads one, replaying its history', async () => {
    const agent = await start();
    expect(agent.pastSessions).toEqual({ list: true, load: true });
    const first = await agent.newSession(process.cwd(), recorder().handlers);
    await expect(agent.listSessions()).resolves.toEqual([]);
    await first.prompt('hello');
    const listed = await agent.listSessions();
    expect(listed).toEqual([
      {
        sessionId: first.id,
        cwd: process.cwd(),
        title: 'hello',
        updatedAt: expect.any(String) as unknown,
      },
    ]);

    const replay = recorder();
    const loaded = await agent.loadSession(first.id, process.cwd(), replay.handlers);
    expect(loaded.id).toBe(first.id);
    expect(loaded.settings.length).toBeGreaterThan(0);
    expect(replay.events[0]).toEqual({ type: 'user_message_chunk', text: 'hello' });
    expect(replay.text()).toContain('You said: **hello**');

    // Closed, it can still be loaded again.
    await loaded.close();
    const again = await agent.loadSession(first.id, process.cwd(), recorder().handlers);
    expect(again.id).toBe(first.id);
  });

  it('streams message chunks and ends the turn', async () => {
    const agent = await start();
    const { handlers, events, text } = recorder();
    const session = await agent.newSession(process.cwd(), handlers);

    await expect(session.prompt('hello')).resolves.toBe('end_turn');
    expect(events.length).toBeGreaterThan(3);
    expect(text()).toContain('You said: **hello**');
  });

  it('forwards a permission request and the chosen option', async () => {
    const agent = await start();
    const { handlers, events, permissionRequests, text } = recorder(() =>
      Promise.resolve({ optionId: 'allow-once' }),
    );
    const session = await agent.newSession(process.cwd(), handlers);

    await expect(session.prompt('permission')).resolves.toBe('end_turn');
    expect(permissionRequests).toEqual([
      {
        toolCall: {
          id: expect.stringMatching(/^mock-tool-/) as unknown,
          title: 'Edit src/example.ts',
          kind: 'edit',
        },
        options: [
          { id: 'allow-once', label: 'Allow', kind: 'allow_once' },
          { id: 'allow-always', label: 'Always allow', kind: 'allow_always' },
          { id: 'reject-once', label: 'Reject', kind: 'reject_once' },
        ],
      },
    ]);
    const toolCall = events.find((event) => event.type === 'tool_call')?.toolCall;
    expect(toolCall).toMatchObject({ kind: 'edit', status: 'pending' });
    expect(events).toContainEqual({
      type: 'tool_call_update',
      toolCall: { id: toolCall?.id, status: 'completed' },
    });
    expect(text()).toContain('updated');
  });

  it('dismisses a pending permission request on cancel', async () => {
    const agent = await start();
    let permissionSignal: AbortSignal | undefined;
    const { handlers } = recorder(
      (_request, signal) =>
        new Promise(() => {
          permissionSignal = signal; // never answered by the "user"
        }),
    );
    const session = await agent.newSession(process.cwd(), handlers);

    const turn = session.prompt('permission');
    await vi.waitFor(() => {
      expect(permissionSignal).toBeDefined();
    });
    await session.cancel();

    await expect(turn).resolves.toBe('cancelled');
    expect(permissionSignal?.aborted).toBe(true);
  });

  it('cancels a running turn', async () => {
    const agent = await start();
    const { handlers, events } = recorder();
    const session = await agent.newSession(process.cwd(), handlers);

    const turn = session.prompt('slow');
    await vi.waitFor(() => {
      expect(events.length).toBeGreaterThan(0);
    });
    await session.cancel();
    await expect(turn).resolves.toBe('cancelled');
  });

  it('rejects the prompt when the agent returns an error', async () => {
    const agent = await start();
    const session = await agent.newSession(process.cwd(), recorder().handlers);
    await expect(session.prompt('error')).rejects.toThrow('scenario "error"');
  });

  it('reports the exit and rejects the prompt when the agent crashes', async () => {
    const agent = await start();
    const session = await agent.newSession(process.cwd(), recorder().handlers);

    await expect(session.prompt('crash')).rejects.toThrow();
    await expect(agent.exited).resolves.toEqual({ code: 1, signal: null });
  });

  it('stops the agent by closing stdin', async () => {
    const agent = await start();
    await expect(agent.stop()).resolves.toEqual({ code: 0, signal: null });
  });

  it('stops listing past sessions when the agent keeps returning a cursor', async () => {
    const agent = await start(0, { MOCK_AGENT_ENDLESS_LIST: '1' });
    const session = await agent.newSession(process.cwd(), recorder().handlers);
    await session.prompt('hello');
    const listed = await agent.listSessions();
    expect(listed.map((s) => s.sessionId)).toEqual([session.id]);
  });

  it('fails clearly when the agent command does not exist', async () => {
    const attempt = startAgent({
      command: 'agent-web-ui-no-such-command',
      args: [],
      cwd: process.cwd(),
    });
    await expect(attempt).rejects.toThrow(AgentStartError);
    await expect(attempt).rejects.toThrow('Cannot start agent');
  });

  it('fails clearly when the command is not an ACP agent', async () => {
    const attempt = startAgent({
      command: process.execPath,
      args: [
        '-e',
        'process.stdin.resume(); process.stdout.write("not json\\n"); setTimeout(() => process.exit(3), 100)',
      ],
      cwd: process.cwd(),
    });
    await expect(attempt).rejects.toThrow(AgentStartError);
  });

  it('times out when the agent never answers initialize', async () => {
    const attempt = startAgent({
      command: process.execPath,
      args: ['-e', 'process.stdin.resume()'],
      cwd: process.cwd(),
      initTimeoutMs: 200,
    });
    await expect(attempt).rejects.toThrow('did not answer "initialize" within 200 ms');
  });

  it('exposes settings and changes them, refusing unsafe values', async () => {
    const agent = await start();
    const { handlers, text } = recorder();
    const session = await agent.newSession(process.cwd(), handlers);

    expect(session.settings.map((s) => [s.id, s.currentValue])).toEqual([
      ['mode', 'mock-mode#agent'],
      ['model', 'mock-fast'],
    ]);
    expect(session.settings[0]?.options.map((o) => o.name)).toEqual(['Agent', 'Plan']);

    const updated = await session.setSetting('model', 'mock-smart');
    expect(updated.find((s) => s.id === 'model')?.currentValue).toBe('mock-smart');
    expect(session.settings).toBe(updated);
    await session.prompt('settings');
    expect(text()).toContain('Model: Mock Smart.');

    await expect(session.setSetting('mode', 'mock-mode#autopilot')).rejects.toThrow(
      SettingNotAllowedError,
    );
    await expect(session.setSetting('allow_all', 'on')).rejects.toThrow(SettingNotAllowedError);
  });

  it('reports settings changed by the agent itself', async () => {
    const agent = await start();
    const { handlers, events } = recorder();
    const session = await agent.newSession(process.cwd(), handlers);

    await session.prompt('plan');
    const update = events.find((e) => e.type === 'settings_update');
    expect(update?.settings.find((s) => s.id === 'mode')?.currentValue).toBe('mock-mode#plan');
    expect(session.settings.find((s) => s.id === 'mode')?.currentValue).toBe('mock-mode#plan');
  });
});
