import { fileURLToPath } from 'node:url';
import type { AgentEvent, PermissionDecision, PermissionRequest } from '@agent-web-ui/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentStartError, startAgent, type AgentProcess, type SessionHandlers } from './index.js';

// Integration tests: the real mock agent, as a child process over stdio.
const MOCK_AGENT = fileURLToPath(new URL('../../../mock-agent/dist/bin.js', import.meta.url));

const agents: AgentProcess[] = [];

afterEach(async () => {
  await Promise.all(agents.splice(0).map((agent) => agent.stop()));
});

async function start(delayMs = 0) {
  const agent = await startAgent({
    command: process.execPath,
    args: [MOCK_AGENT],
    cwd: process.cwd(),
    env: { ...process.env, MOCK_AGENT_DELAY_MS: String(delayMs) },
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
        toolCall: { id: 'mock-tool-1' },
        options: [
          { id: 'allow-once', label: 'Allow', kind: 'allow_once' },
          { id: 'allow-always', label: 'Always allow', kind: 'allow_always' },
          { id: 'reject-once', label: 'Reject', kind: 'reject_once' },
        ],
      },
    ]);
    const toolCall = events.find((event) => event.type === 'tool_call')?.toolCall;
    expect(toolCall).toMatchObject({ id: 'mock-tool-1', kind: 'edit', status: 'pending' });
    expect(events).toContainEqual({
      type: 'tool_call_update',
      toolCall: { id: 'mock-tool-1', status: 'completed' },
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
});
