import type { ToolCall } from '@agent-web-ui/shared';
import { describe, expect, it } from 'vitest';
import { segmentItems, summarizeActivity } from './activity.ts';
import type { ChatItem } from './state.ts';
import { indexSubagents } from './subagents.ts';

let n = 0;
const id = () => `item-${String(++n)}`;
const tool = (extra: Partial<ToolCall> = {}): ChatItem => ({
  kind: 'tool',
  id: id(),
  toolCall: {
    id: `t${String(n)}`,
    title: `Tool ${String(n)}`,
    kind: 'read',
    status: 'completed',
    content: [],
    locations: [],
    ...extra,
  },
});
const say = (text: string): ChatItem => ({ kind: 'agent', id: id(), text, messageId: 'm' });
const think = (): ChatItem => ({ kind: 'thought', id: id(), text: '…' });
const permission = (status: 'pending' | 'answered'): ChatItem => ({
  kind: 'permission',
  id: id(),
  requestId: `r${String(n)}`,
  request: { toolCall: { id: 'x', title: 'npm test' }, options: [] },
  status,
  chosenOptionId: null,
});
const user = (): ChatItem => ({ kind: 'user', id: id(), text: 'go' });

const segment = (items: ChatItem[]) =>
  segmentItems(items, indexSubagents(items)).map((s) =>
    s.kind === 'item' ? s.item.kind : `activity(${String(s.items.length)})`,
  );

describe('segmentItems', () => {
  it('folds two or more actions in a row, and leaves a single one alone', () => {
    expect(segment([user(), think(), tool(), tool(), say('Done.'), tool(), say('Bye.')])).toEqual([
      'user',
      'activity(3)',
      'agent',
      'tool',
      'agent',
    ]);
  });

  it('keeps answered permissions in the run, and shows pending ones after it', () => {
    expect(segment([tool(), permission('answered'), tool()])).toEqual(['activity(3)']);
    expect(segment([tool(), permission('pending'), tool(), say('x')])).toEqual([
      'activity(2)',
      'permission',
      'agent',
    ]);
    // Nothing to fold: the request stays in place.
    expect(segment([tool(), permission('pending')])).toEqual(['tool', 'permission']);
  });

  it('folds Info notices, but not errors', () => {
    const info: ChatItem = { kind: 'agent', id: id(), text: 'Info: compacting' };
    const error: ChatItem = { kind: 'agent', id: id(), text: 'Error: boom' };
    expect(segment([tool(), info, tool()])).toEqual(['activity(3)']);
    expect(segment([tool(), error, tool()])).toEqual(['tool', 'agent', 'tool']);
  });

  it('counts a sub-agent shown in its call once', () => {
    const task = tool({ id: 'call_t', startedAgentId: 'a' });
    const group: ChatItem = { kind: 'subagent', id: id(), agentId: 'a', items: [tool()], seq: n };
    expect(segment([task, group])).toEqual(['tool']);
    expect(segment([task, group, tool()])).toEqual(['activity(2)']);
  });
});

describe('summarizeActivity', () => {
  const summarize = (items: ChatItem[], turnActive: boolean, isLast = true) =>
    summarizeActivity(items, indexSubagents(items), turnActive, isLast, items);

  it('counts sub-agents and tool calls', () => {
    const task = tool({ id: 'call_t', startedAgentId: 'a', title: 'Explore' });
    const group: ChatItem = { kind: 'subagent', id: id(), agentId: 'a', items: [], seq: n };
    expect(summarize([task, group, tool(), think()], false)).toEqual({
      status: 'completed',
      label: '1 sub-agent · 1 tool call',
      current: null,
      failed: 0,
    });
  });

  it('says what runs now while the group is folded', () => {
    const running = tool({ status: 'in_progress', command: 'npm test' });
    expect(summarize([tool(), running], true)).toMatchObject({
      status: 'in_progress',
      current: 'npm test',
    });
    expect(summarize([tool(), think()], true)).toMatchObject({ current: 'Thinking…' });
    // An earlier group whose calls are done is done, even during the turn.
    expect(summarize([tool(), tool()], true, false)).toMatchObject({
      status: 'completed',
      current: null,
    });
  });

  it('counts failures', () => {
    expect(summarize([tool({ status: 'failed' }), tool()], false)).toMatchObject({ failed: 1 });
  });
});
