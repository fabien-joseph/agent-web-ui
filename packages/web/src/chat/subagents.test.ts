import type { ToolCall } from '@agent-web-ui/shared';
import { describe, expect, it } from 'vitest';
import type { ChatItem } from './state.ts';
import {
  allTools,
  indexSubagents,
  subagentActivity,
  subagentStatus,
  type SubagentItem,
  type ToolItem,
} from './subagents.ts';

const call = (id: string, extra: Partial<ToolCall> = {}): ToolItem => ({
  kind: 'tool',
  id: `item-${id}`,
  toolCall: {
    id,
    title: id,
    kind: 'other',
    status: 'completed',
    content: [],
    locations: [],
    ...extra,
  },
});
const group = (agentId: string, items: ChatItem[], n: number, seq = n + 1): SubagentItem => ({
  kind: 'subagent',
  id: `item-${String(n)}`,
  agentId,
  items,
  seq,
});
const answer = (n: number, text = 'Done.'): ChatItem => ({
  kind: 'agent',
  id: `item-${String(n)}`,
  text,
  messageId: `m${String(n)}`,
});

describe('indexSubagents', () => {
  it('links a sub-agent to the call with its id, or to the call that started it', () => {
    const search = call('call_s', { title: 'search_code_subagent' });
    const task = call('call_t', { startedAgentId: 'uuid-1' });
    const a = group('call_s', [], 10);
    const b = group('uuid-1', [], 11);
    const orphan = group('uuid-2', [], 12);
    const index = indexSubagents([search, task, a, b, orphan]);
    expect(index.byParent.get(search.id)).toEqual([a]);
    expect(index.byParent.get(task.id)).toEqual([b]);
    expect(index.parentOf.get(a.id)).toBe(search);
    expect(index.parentOf.has(orphan.id)).toBe(false);
  });

  it('links a sub-agent started by another sub-agent', () => {
    const nested = call('call_n');
    const outer = group('outer', [nested], 1);
    const inner = group('call_n', [], 2);
    expect(indexSubagents([outer, inner]).parentOf.get(inner.id)).toBe(nested);
    expect(allTools([outer, inner])).toEqual([nested]);
  });
});

describe('subagentStatus', () => {
  it('is running while its call or one of its tools runs', () => {
    const parent = call('p', { status: 'in_progress' });
    expect(subagentStatus([group('p', [answer(2)], 1)], parent, true, [])).toBe('in_progress');
    const busy = group('a', [call('r', { status: 'pending' })], 1);
    expect(subagentStatus([busy], undefined, true, [])).toBe('in_progress');
  });

  it('is done once it answered and the main agent went on after it', () => {
    const g = group('a', [answer(2)], 1, 3);
    expect(subagentStatus([g], undefined, true, [g])).toBe('in_progress');
    const later = answer(3, 'Main agent summary');
    expect(subagentStatus([g], undefined, true, [g, later])).toBe('completed');
  });

  it('is done when the turn ends, failed when its call failed or it only reported errors', () => {
    expect(subagentStatus([group('a', [], 1)], undefined, false, [])).toBe('completed');
    expect(subagentStatus([group('a', [], 1)], call('a', { status: 'failed' }), true, [])).toBe(
      'failed',
    );
    const error: ChatItem = { kind: 'agent', id: 'item-2', text: 'Error: 400 not supported' };
    expect(subagentStatus([group('a', [error], 1)], undefined, false, [])).toBe('failed');
  });

  it('reports an interrupted turn', () => {
    const stopped: ToolItem = { ...call('r', { status: 'in_progress' }), interrupted: 'cancelled' };
    expect(subagentStatus([group('a', [stopped], 1)], undefined, false, [])).toBe('cancelled');
  });
});

describe('subagentActivity', () => {
  it('shows the current step while running, then a summary', () => {
    const g = group('a', [call('r1'), call('r2', { title: 'Viewing a.ts' })], 1);
    expect(subagentActivity([g], true)).toBe('Viewing a.ts');
    expect(subagentActivity([g], false)).toBe('2 tool calls');
    expect(subagentActivity([group('a', [answer(2)], 1)], true)).toBe('Writing its answer…');
  });

  it('shows the message of a sub-agent that made no tool call', () => {
    const error: ChatItem = { kind: 'agent', id: 'item-2', text: 'Error: 400\nmore' };
    expect(subagentActivity([group('a', [error], 1)], false)).toBe('Error: 400');
  });
});
