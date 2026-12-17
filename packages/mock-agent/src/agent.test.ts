import {
  client,
  methods,
  PROTOCOL_VERSION,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionUpdate,
} from '@agentclientprotocol/sdk';
import { describe, expect, it, vi } from 'vitest';
import { createMockAgent } from './agent.js';

type PermissionAnswer = (
  request: RequestPermissionRequest,
) => RequestPermissionResponse | Promise<RequestPermissionResponse>;

async function connect(answer: PermissionAnswer = () => ({ outcome: { outcome: 'cancelled' } })) {
  const updates: SessionUpdate[] = [];
  const permissionRequests: RequestPermissionRequest[] = [];
  const onCrash = vi.fn();
  const connection = client({ name: 'test' })
    .onNotification(methods.client.session.update, ({ params }) => {
      updates.push(params.update);
    })
    .onRequest(methods.client.session.requestPermission, ({ params }) => {
      permissionRequests.push(params);
      return answer(params);
    })
    .connect(createMockAgent({ onCrash }));

  const init = await connection.agent.request(methods.agent.initialize, {
    protocolVersion: PROTOCOL_VERSION,
    clientCapabilities: {},
  });
  const { sessionId } = await connection.agent.request(methods.agent.session.new, {
    cwd: '/tmp',
    mcpServers: [],
  });
  const prompt = (text: string) =>
    connection.agent.request(methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text }],
    });
  const messageText = () =>
    updates
      .map((u) =>
        u.sessionUpdate === 'agent_message_chunk' && u.content.type === 'text'
          ? u.content.text
          : '',
      )
      .join('');

  return { connection, init, sessionId, prompt, updates, permissionRequests, messageText, onCrash };
}

describe('mock agent', () => {
  it('negotiates ACP v1', async () => {
    const { init } = await connect();
    expect(init.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(init.agentInfo?.name).toBe('mock-agent');
  });

  it('streams a Markdown answer in several chunks', async () => {
    const { prompt, updates, messageText } = await connect();
    const response = await prompt('hello there');
    expect(response.stopReason).toBe('end_turn');
    expect(updates.length).toBeGreaterThan(3);
    expect(messageText()).toContain('You said: **hello there**');
    expect(messageText()).toContain('```diff');
  });

  it('asks permission and applies the edit when allowed', async () => {
    const { prompt, updates, permissionRequests, messageText } = await connect(() => ({
      outcome: { outcome: 'selected', optionId: 'allow-once' },
    }));
    const response = await prompt('permission please');

    expect(response.stopReason).toBe('end_turn');
    expect(permissionRequests).toHaveLength(1);
    expect(permissionRequests[0]?.options.map((o) => o.kind)).toEqual([
      'allow_once',
      'allow_always',
      'reject_once',
    ]);
    expect(updates).toContainEqual(
      expect.objectContaining({ sessionUpdate: 'tool_call', kind: 'edit', status: 'pending' }),
    );
    expect(updates).toContainEqual(
      expect.objectContaining({ sessionUpdate: 'tool_call_update', status: 'completed' }),
    );
    expect(messageText()).toContain('updated');
  });

  it('does not apply the edit when rejected', async () => {
    const { prompt, updates, messageText } = await connect(() => ({
      outcome: { outcome: 'selected', optionId: 'reject-once' },
    }));
    await prompt('permission');
    expect(updates).toContainEqual(
      expect.objectContaining({ sessionUpdate: 'tool_call_update', status: 'failed' }),
    );
    expect(messageText()).toContain('did not change');
  });

  it('asks two permissions at once in the permissions scenario', async () => {
    let bothAsked: () => void = () => undefined;
    const asked = new Promise<void>((resolve) => {
      bothAsked = resolve;
    });
    let count = 0;
    const { prompt, permissionRequests, messageText } = await connect(async (params) => {
      count += 1;
      if (count === 2) bothAsked();
      // Each answer waits for the other request: they are pending together.
      await asked;
      return {
        outcome: {
          outcome: 'selected',
          optionId: params.toolCall.title === 'Edit src/a.ts' ? 'allow-once' : 'reject-once',
        },
      };
    });
    const response = await prompt('permissions');
    expect(response.stopReason).toBe('end_turn');
    expect(permissionRequests.map((p) => p.toolCall.title)).toEqual([
      'Edit src/a.ts',
      'Edit src/b.ts',
    ]);
    expect(messageText()).toContain('Done: src/a.ts updated.');
  });

  it('ends the turn as cancelled when the permission request is cancelled', async () => {
    const { prompt } = await connect();
    const response = await prompt('permission');
    expect(response.stopReason).toBe('cancelled');
  });

  it('fails the prompt with a JSON-RPC error', async () => {
    const { prompt } = await connect();
    await expect(prompt('error')).rejects.toThrow('scenario "error"');
  });

  it('calls onCrash for the crash scenario', async () => {
    const { prompt, onCrash } = await connect();
    await prompt('crash').catch(() => undefined);
    expect(onCrash).toHaveBeenCalledOnce();
  });

  it('stops a slow turn on session/cancel', async () => {
    const { connection, sessionId, prompt, updates } = await connect();
    const pending = prompt('slow');
    await vi.waitFor(() => {
      expect(updates.length).toBeGreaterThan(0);
    });
    await connection.agent.notify(methods.agent.session.cancel, { sessionId });
    const response = await pending;
    expect(response.stopReason).toBe('cancelled');
  });
});
