import type * as acp from '@agentclientprotocol/sdk';
import { describe, expect, it } from 'vitest';
import {
  toElicitationResponse,
  toQuestionRequest,
  isSettingChoiceAllowed,
  toAgentEvent,
  toPermissionRequest,
  toSessionSettings,
  toToolCallContent,
  toToolKind,
} from './mapping.js';

describe('toAgentEvent', () => {
  it('keeps the command line of a shell tool call', () => {
    expect(
      toAgentEvent({
        sessionUpdate: 'tool_call',
        toolCallId: 't1',
        title: 'Run tests',
        kind: 'execute',
        rawInput: { command: 'npm test', description: 'x' },
      }),
    ).toMatchObject({ toolCall: { command: 'npm test' } });
    expect(
      toAgentEvent({
        sessionUpdate: 'tool_call_update',
        toolCallId: 't1',
        rawInput: { command: 3 },
      }),
    ).toEqual({ type: 'tool_call_update', toolCall: { id: 't1' } });
  });

  it('maps replayed user message chunks (text and images)', () => {
    expect(
      toAgentEvent({
        sessionUpdate: 'user_message_chunk',
        content: { type: 'text', text: 'hi' },
      }),
    ).toEqual({ type: 'user_message_chunk', text: 'hi' });
    expect(
      toAgentEvent({
        sessionUpdate: 'user_message_chunk',
        content: { type: 'image', mimeType: 'image/png', data: 'AAAA' },
      }),
    ).toEqual({ type: 'user_message_chunk', image: { mimeType: 'image/png', data: 'AAAA' } });
    expect(
      toAgentEvent({
        sessionUpdate: 'user_message_chunk',
        content: { type: 'image', mimeType: 'image/tiff', data: 'AAAA' },
      }),
    ).toBeNull();
  });

  it('maps command lists', () => {
    expect(
      toAgentEvent({
        sessionUpdate: 'available_commands_update',
        availableCommands: [
          { name: 'usage', description: 'Show usage' },
          { name: 'review', description: 'Review', input: { hint: 'instructions' } },
        ],
      }),
    ).toEqual({
      type: 'commands_update',
      commands: [
        { name: 'usage', description: 'Show usage' },
        { name: 'review', description: 'Review', hint: 'instructions' },
      ],
    });
  });

  it('maps plan updates', () => {
    expect(
      toAgentEvent({
        sessionUpdate: 'plan',
        entries: [
          { content: 'Read', priority: 'high', status: 'completed' },
          { content: 'Write', priority: 'medium', status: 'in_progress' },
        ],
      }),
    ).toEqual({
      type: 'plan',
      entries: [
        { content: 'Read', priority: 'high', status: 'completed' },
        { content: 'Write', priority: 'medium', status: 'in_progress' },
      ],
    });
  });

  it('maps usage updates', () => {
    expect(
      toAgentEvent({
        sessionUpdate: 'usage_update',
        used: 5000,
        size: 128000,
        cost: { amount: 0.02, currency: 'USD' },
      }),
    ).toEqual({
      type: 'usage_update',
      usage: { usedTokens: 5000, contextSize: 128000, cost: { amount: 0.02, currency: 'USD' } },
    });
    expect(toAgentEvent({ sessionUpdate: 'usage_update', used: 1, size: 2 })).toEqual({
      type: 'usage_update',
      usage: { usedTokens: 1, contextSize: 2 },
    });
  });

  it('maps agent_message_chunk text to message_chunk', () => {
    const update = {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: 'hello' },
    } satisfies acp.SessionUpdate;
    expect(toAgentEvent(update)).toEqual({ type: 'message_chunk', text: 'hello' });
  });

  it('keeps the messageId of message and thought chunks', () => {
    const message = {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: 'hi' },
      messageId: 'm1',
    } satisfies acp.SessionUpdate;
    expect(toAgentEvent(message)).toEqual({ type: 'message_chunk', text: 'hi', messageId: 'm1' });
    const thought = {
      sessionUpdate: 'agent_thought_chunk',
      content: { type: 'text', text: 'hmm' },
      messageId: null,
    } satisfies acp.SessionUpdate;
    expect(toAgentEvent(thought)).toEqual({ type: 'thought_chunk', text: 'hmm' });
  });

  it('returns null for non-text message content', () => {
    const update = {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'image', data: 'AAAA', mimeType: 'image/png' },
    } satisfies acp.SessionUpdate;
    expect(toAgentEvent(update)).toBeNull();
  });

  it('maps agent_thought_chunk text to thought_chunk', () => {
    const update = {
      sessionUpdate: 'agent_thought_chunk',
      content: { type: 'text', text: 'hmm' },
    } satisfies acp.SessionUpdate;
    expect(toAgentEvent(update)).toEqual({ type: 'thought_chunk', text: 'hmm' });
  });

  it('maps tool_call with content and locations', () => {
    const update = {
      sessionUpdate: 'tool_call',
      toolCallId: 'tc1',
      title: 'Edit file',
      kind: 'edit',
      status: 'in_progress',
      content: [
        { type: 'diff', path: '/a.ts', oldText: 'a', newText: 'b' },
        { type: 'content', content: { type: 'text', text: 'done' } },
      ],
      locations: [{ path: '/a.ts', line: 3 }, { path: '/b.ts' }],
    } satisfies acp.SessionUpdate;
    expect(toAgentEvent(update)).toEqual({
      type: 'tool_call',
      toolCall: {
        id: 'tc1',
        title: 'Edit file',
        kind: 'edit',
        status: 'in_progress',
        content: [
          { type: 'diff', path: '/a.ts', oldText: 'a', newText: 'b' },
          { type: 'text', text: 'done' },
        ],
        locations: ['/a.ts', '/b.ts'],
      },
    });
  });

  it('applies defaults to a minimal tool_call', () => {
    const update = {
      sessionUpdate: 'tool_call',
      toolCallId: 'tc2',
      title: 'Run',
    } satisfies acp.SessionUpdate;
    expect(toAgentEvent(update)).toEqual({
      type: 'tool_call',
      toolCall: {
        id: 'tc2',
        title: 'Run',
        kind: 'other',
        status: 'pending',
        content: [],
        locations: [],
      },
    });
  });

  it('builds a tool_call_update patch with only present fields', () => {
    const update = {
      sessionUpdate: 'tool_call_update',
      toolCallId: 'tc1',
      status: 'completed',
      title: null,
      kind: null,
      content: undefined,
      locations: null,
    } satisfies acp.SessionUpdate;
    expect(toAgentEvent(update)).toEqual({
      type: 'tool_call_update',
      toolCall: { id: 'tc1', status: 'completed' },
    });
  });

  it('maps all present fields of a tool_call_update', () => {
    const update = {
      sessionUpdate: 'tool_call_update',
      toolCallId: 'tc1',
      title: 'New',
      kind: 'read',
      status: 'failed',
      content: [{ type: 'content', content: { type: 'text', text: 'x' } }],
      locations: [{ path: '/c.ts' }],
    } satisfies acp.SessionUpdate;
    expect(toAgentEvent(update)).toEqual({
      type: 'tool_call_update',
      toolCall: {
        id: 'tc1',
        title: 'New',
        kind: 'read',
        status: 'failed',
        content: [{ type: 'text', text: 'x' }],
        locations: ['/c.ts'],
      },
    });
  });
});

describe('toAgentEvent with sub-agents (Copilot CLI 1.0.128)', () => {
  const meta = (agentId: string) => ({ 'github.com/copilot': { agentId } });

  it('keeps the sub-agent of message and thought chunks', () => {
    expect(
      toAgentEvent({
        sessionUpdate: 'agent_message_chunk',
        messageId: 'm1',
        content: { type: 'text', text: 'hi' },
        _meta: meta('call_1'),
      }),
    ).toEqual({ type: 'message_chunk', text: 'hi', messageId: 'm1', agentId: 'call_1' });
    expect(
      toAgentEvent({
        sessionUpdate: 'agent_thought_chunk',
        content: { type: 'text', text: 'hmm' },
        _meta: meta('a-1'),
      }),
    ).toEqual({ type: 'thought_chunk', text: 'hmm', agentId: 'a-1' });
  });

  it('keeps the sub-agent of tool calls and their updates', () => {
    expect(
      toAgentEvent({
        sessionUpdate: 'tool_call',
        toolCallId: 't1',
        title: 'Viewing a.ts',
        kind: 'read',
        _meta: meta('a-1'),
      }),
    ).toMatchObject({ toolCall: { id: 't1', agentId: 'a-1' } });
    expect(
      toAgentEvent({
        sessionUpdate: 'tool_call_update',
        toolCallId: 't1',
        status: 'completed',
        _meta: meta('a-1'),
      }),
    ).toEqual({
      type: 'tool_call_update',
      toolCall: { id: 't1', status: 'completed', agentId: 'a-1' },
    });
  });

  it('ignores other or malformed _meta', () => {
    expect(
      toAgentEvent({
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text: 'x' },
        _meta: { 'github.com/copilot': { agentId: 3 }, other: { agentId: 'no' } },
      }),
    ).toEqual({ type: 'message_chunk', text: 'x' });
  });

  it('notes the sub-agent a task call started, and only that', () => {
    expect(
      toAgentEvent({
        sessionUpdate: 'tool_call_update',
        toolCallId: 'call_task',
        status: 'completed',
        rawOutput: {
          content:
            "Agent started in background with agent_id: 5b0fcb37-3058-4754-b574-600c60932dec. You'll be notified when it completes.",
        },
      }),
    ).toMatchObject({
      toolCall: { id: 'call_task', startedAgentId: '5b0fcb37-3058-4754-b574-600c60932dec' },
    });
    // Sync mode: the answer comes at the end, with the agent's id.
    expect(
      toAgentEvent({
        sessionUpdate: 'tool_call_update',
        toolCallId: 'call_sync',
        status: 'completed',
        rawOutput: {
          content: 'Agent response (agent_id: e5683e7d-5819-425d-9d96-a794a37c80f7):\n\ncoucou1',
        },
      }),
    ).toMatchObject({
      toolCall: { id: 'call_sync', startedAgentId: 'e5683e7d-5819-425d-9d96-a794a37c80f7' },
    });
    // read_agent also names an agent, but does not start one.
    expect(
      toAgentEvent({
        sessionUpdate: 'tool_call_update',
        toolCallId: 'call_read',
        status: 'completed',
        rawOutput: { content: 'Agent is idle (waiting for messages). agent_id: 5b0fcb37' },
      }),
    ).toEqual({ type: 'tool_call_update', toolCall: { id: 'call_read', status: 'completed' } });
  });
});

describe('toToolKind', () => {
  it('maps known kinds and falls back to other', () => {
    expect(toToolKind('edit')).toBe('edit');
    expect(toToolKind('switch_mode')).toBe('other');
    expect(toToolKind(null)).toBe('other');
    expect(toToolKind(undefined)).toBe('other');
  });
});

describe('toToolCallContent', () => {
  it('maps a diff without oldText to oldText null', () => {
    expect(toToolCallContent([{ type: 'diff', path: '/n.ts', newText: 'x' }])).toEqual([
      { type: 'diff', path: '/n.ts', oldText: null, newText: 'x' },
    ]);
  });

  it('ignores terminal content', () => {
    expect(toToolCallContent([{ type: 'terminal', terminalId: 't1' }])).toEqual([]);
  });
});

describe('toPermissionRequest', () => {
  it('keeps the programs of a shell command', () => {
    const request = toPermissionRequest({
      sessionId: 's',
      toolCall: {
        toolCallId: 't',
        rawInput: { command: 'git log | grep x', commands: ['git', 'grep', 3] },
      },
      options: [],
    });
    expect(request.commands).toEqual(['git', 'grep']);
    expect(
      toPermissionRequest({ sessionId: 's', toolCall: { toolCallId: 't' }, options: [] }),
    ).not.toHaveProperty('commands');
  });

  it('maps options and the tool call patch', () => {
    const request = {
      sessionId: 's1',
      toolCall: { toolCallId: 'tc1', title: 'Delete', kind: 'delete' },
      options: [
        { optionId: 'o1', name: 'Allow', kind: 'allow_once' },
        { optionId: 'o2', name: 'Reject', kind: 'reject_always' },
      ],
    } satisfies acp.RequestPermissionRequest;
    expect(toPermissionRequest(request)).toEqual({
      toolCall: { id: 'tc1', title: 'Delete', kind: 'delete' },
      options: [
        { id: 'o1', label: 'Allow', kind: 'allow_once' },
        { id: 'o2', label: 'Reject', kind: 'reject_always' },
      ],
    });
  });
});

// Shaped like GitHub Copilot CLI's `session/new` response.
const copilotOptions = (mode = 'acp#agent'): acp.SessionConfigOption[] => [
  {
    type: 'select',
    id: 'mode',
    name: 'Mode',
    category: 'mode',
    currentValue: mode,
    options: [
      { value: 'acp#agent', name: 'Agent', description: 'Default agent mode' },
      { value: 'acp#plan', name: 'Plan' },
      {
        value: 'acp#autopilot',
        name: 'Autopilot',
        description: 'Autonomous mode that enables allow-all',
      },
    ],
  },
  {
    type: 'select',
    id: 'model',
    name: 'Model',
    category: 'model',
    currentValue: 'gpt',
    options: [
      { group: 'fast', name: 'Fast', options: [{ value: 'gpt', name: 'GPT' }] },
      { group: 'dup', name: 'Duplicate', options: [{ value: 'gpt', name: 'GPT' }] },
      { group: 'smart', name: 'Smart', options: [{ value: 'claude', name: 'Claude' }] },
    ],
  },
  {
    type: 'select',
    id: 'allow_all',
    name: 'Permissions',
    category: 'permissions',
    currentValue: 'off',
    options: [
      { value: 'off', name: 'Manual' },
      { value: 'on', name: 'Allow All' },
    ],
  },
  {
    type: 'select',
    id: 'reasoning_effort',
    name: 'Reasoning effort',
    category: 'thought_level',
    currentValue: 'medium',
    options: [
      { value: 'low', name: 'low' },
      { value: 'medium', name: 'medium' },
    ],
  },
  { type: 'boolean', id: 'fast', name: 'Fast', category: 'model', currentValue: false },
];

describe('toSessionSettings', () => {
  it('shows the context size setting, which Copilot sends without a category', () => {
    const settings = toSessionSettings([
      {
        type: 'select',
        id: 'contextTier',
        name: 'Context',
        currentValue: 'default',
        options: [
          { value: 'default', name: '100K' },
          { value: 'long_context', name: '936K' },
        ],
      },
      {
        type: 'select',
        id: 'somethingElse',
        name: 'Other',
        currentValue: 'a',
        options: [{ value: 'a', name: 'A' }],
      },
    ]);
    expect(settings).toEqual([
      expect.objectContaining({ id: 'contextTier', category: 'context_size' }),
    ]);
  });

  it('exposes mode, model and reasoning effort choices, without unsafe options or duplicates', () => {
    expect(toSessionSettings(copilotOptions())).toEqual([
      {
        id: 'mode',
        name: 'Mode',
        category: 'mode',
        currentValue: 'acp#agent',
        options: [
          { value: 'acp#agent', name: 'Agent', description: 'Default agent mode' },
          { value: 'acp#plan', name: 'Plan' },
        ],
      },
      {
        id: 'model',
        name: 'Model',
        category: 'model',
        currentValue: 'gpt',
        options: [
          { value: 'gpt', name: 'GPT' },
          { value: 'claude', name: 'Claude' },
        ],
      },
      {
        id: 'reasoning_effort',
        name: 'Reasoning effort',
        category: 'thought_level',
        currentValue: 'medium',
        options: [
          { value: 'low', name: 'low' },
          { value: 'medium', name: 'medium' },
        ],
      },
    ]);
  });

  it('passes on the cost Copilot reports, even from a duplicate entry', () => {
    const [model] = toSessionSettings([
      {
        type: 'select',
        id: 'model',
        name: 'Model',
        category: 'model',
        currentValue: 'auto',
        options: [
          { value: 'auto', name: 'Auto', description: 'Let Copilot pick' },
          { value: 'auto', name: 'Auto', _meta: { copilotUsage: '1x' } },
          { value: 'opus', name: 'Opus', _meta: { copilotUsage: '3x' } },
          { value: 'odd', name: 'Odd', _meta: { copilotUsage: 3 } },
        ],
      },
    ]);
    expect(model?.options).toEqual([
      { value: 'auto', name: 'Auto', description: 'Let Copilot pick', cost: '1x' },
      { value: 'opus', name: 'Opus', cost: '3x' },
      { value: 'odd', name: 'Odd' },
    ]);
  });

  it('keeps an unsafe option that is already selected, flagged', () => {
    const [mode] = toSessionSettings(copilotOptions('acp#autopilot'));
    expect(mode?.options.at(-1)).toMatchObject({ value: 'acp#autopilot', unsafe: true });
  });

  it('handles agents without config options', () => {
    expect(toSessionSettings(undefined)).toEqual([]);
    expect(toSessionSettings(null)).toEqual([]);
  });
});

describe('isSettingChoiceAllowed', () => {
  it('allows offered options only', () => {
    const settings = toSessionSettings(copilotOptions('acp#autopilot'));
    expect(isSettingChoiceAllowed(settings, 'model', 'claude')).toBe(true);
    expect(isSettingChoiceAllowed(settings, 'mode', 'acp#plan')).toBe(true);
    expect(isSettingChoiceAllowed(settings, 'mode', 'acp#autopilot')).toBe(false);
    expect(isSettingChoiceAllowed(settings, 'allow_all', 'on')).toBe(false);
    expect(isSettingChoiceAllowed(settings, 'model', 'unknown')).toBe(false);
  });
});

describe('toQuestionRequest (Copilot CLI 1.0.129 ask_user)', () => {
  it('maps a form question tied to its tool call', () => {
    const params = {
      sessionId: 's1',
      toolCallId: 'call_1',
      mode: 'form',
      message: 'Which color do you prefer: red or blue?',
      requestedSchema: {
        type: 'object',
        properties: {
          color: { title: 'Preferred color', enum: ['Red', 'Blue'], type: 'string' },
          urgent: { title: 'urgent', description: 'Is this urgent?', type: 'boolean' },
          priority: { title: 'priority', type: 'integer', minimum: 1, maximum: 5 },
          target: {
            type: 'string',
            oneOf: [
              { const: 'eu', title: 'Europe' },
              { const: 'us', title: 'United States' },
            ],
          },
          envs: { type: 'array', items: { type: 'string', enum: ['dev', 'prod'] } },
          name: { type: 'string', maxLength: 20 },
        },
        required: ['name'],
      },
    } as acp.CreateElicitationRequest;
    expect(toQuestionRequest(params)).toEqual({
      message: 'Which color do you prefer: red or blue?',
      toolCallId: 'call_1',
      fields: [
        {
          name: 'color',
          title: 'Preferred color',
          required: false,
          kind: 'choice',
          options: [
            { value: 'Red', label: 'Red' },
            { value: 'Blue', label: 'Blue' },
          ],
        },
        {
          name: 'urgent',
          title: 'urgent',
          description: 'Is this urgent?',
          required: false,
          kind: 'boolean',
        },
        {
          name: 'priority',
          title: 'priority',
          required: false,
          kind: 'number',
          integer: true,
          minimum: 1,
          maximum: 5,
        },
        {
          name: 'target',
          required: false,
          kind: 'choice',
          options: [
            { value: 'eu', label: 'Europe' },
            { value: 'us', label: 'United States' },
          ],
        },
        {
          name: 'envs',
          required: false,
          kind: 'multi',
          options: [
            { value: 'dev', label: 'dev' },
            { value: 'prod', label: 'prod' },
          ],
        },
        { name: 'name', required: true, kind: 'text', maxLength: 20 },
      ],
    });
  });

  it('refuses other modes, and answers in ACP terms', () => {
    expect(
      toQuestionRequest({
        sessionId: 's1',
        mode: 'url',
        elicitationId: 'e',
        url: 'https://example.com',
        message: 'Sign in',
      }),
    ).toBeNull();
    expect(toElicitationResponse(null)).toEqual({ action: 'cancel' });
    expect(toElicitationResponse({ action: 'decline' })).toEqual({ action: 'decline' });
    expect(toElicitationResponse({ action: 'accept', values: { color: 'Red' } })).toEqual({
      action: 'accept',
      content: { color: 'Red' },
    });
  });
});
