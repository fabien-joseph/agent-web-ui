import { itemNumber, type ChatItem } from './state.ts';

export type SubagentItem = Extract<ChatItem, { kind: 'subagent' }>;
export type ToolItem = Extract<ChatItem, { kind: 'tool' }>;

/** Every tool call, including those made by sub-agents. */
export function allTools(items: readonly ChatItem[]): ToolItem[] {
  return items.flatMap((item) =>
    item.kind === 'tool' ? [item] : item.kind === 'subagent' ? allTools(item.items) : [],
  );
}

export interface SubagentIndex {
  /** Sub-agent groups by the item id of the tool call that started them. */
  byParent: ReadonlyMap<string, SubagentItem[]>;
  /** The tool call that started each group, by group item id. */
  parentOf: ReadonlyMap<string, ToolItem>;
}

/**
 * Finds the tool call behind each sub-agent: the call whose id is the
 * sub-agent's id (Copilot's `search_code_subagent`…), or the call that
 * reported starting it (Copilot's `task`). A group without one is shown on
 * its own, where its first update arrived.
 */
export function indexSubagents(items: readonly ChatItem[]): SubagentIndex {
  const byParent = new Map<string, SubagentItem[]>();
  const parentOf = new Map<string, ToolItem>();
  const tools = allTools(items);
  for (const group of items) {
    if (group.kind !== 'subagent') continue;
    const own = new Set(allTools(group.items));
    const parent = tools.findLast(
      (t) =>
        !own.has(t) &&
        (t.toolCall.id === group.agentId || t.toolCall.startedAgentId === group.agentId),
    );
    if (!parent) continue;
    parentOf.set(group.id, parent);
    byParent.set(parent.id, [...(byParent.get(parent.id) ?? []), group]);
  }
  return { byParent, parentOf };
}

export type SubagentStatus = 'in_progress' | 'completed' | 'failed' | 'cancelled' | 'interrupted';

/** Copilot reports a sub-agent that could not run as an "Error: …" message without a messageId. */
const isErrorNotice = (item: ChatItem) =>
  item.kind === 'agent' && item.messageId === undefined && item.text.startsWith('Error:');

/** A sub-agent that only reported errors (e.g. "400 The requested model is not supported"). */
function onlyErrors(group: SubagentItem): boolean {
  return group.items.length > 0 && group.items.every(isErrorNotice);
}

const isActive = (tool: ToolItem) =>
  !tool.interrupted &&
  (tool.toolCall.status === 'pending' || tool.toolCall.status === 'in_progress');

/**
 * Sub-agents do not report their end. One is done when the turn ends, or
 * once it has answered (its last item is a message) and the main agent has
 * gone on after it (new items in the conversation since its last update).
 * Until then it is working, as long as its call or one of its tools runs.
 */
export function subagentStatus(
  groups: readonly SubagentItem[],
  parent: ToolItem | undefined,
  turnActive: boolean,
  conversation: readonly ChatItem[],
): SubagentStatus {
  const tools = [...(parent ? [parent] : []), ...groups.flatMap((g) => allTools(g.items))];
  const interrupted = tools.find((t) => t.interrupted !== undefined)?.interrupted;
  if (interrupted !== undefined) return interrupted === 'cancelled' ? 'cancelled' : 'interrupted';
  if (tools.some(isActive)) return 'in_progress';
  if (parent?.toolCall.status === 'failed' || groups.every(onlyErrors)) return 'failed';
  if (!turnActive) return 'completed';
  const finished = (group: SubagentItem) =>
    group.items.at(-1)?.kind === 'agent' &&
    conversation.some((item) => item.kind !== 'subagent' && itemNumber(item) >= group.seq);
  return groups.every(finished) ? 'completed' : 'in_progress';
}

/**
 * What a running sub-agent does now; once done, how many tool calls it made,
 * or the start of its last message when it made none (e.g. its error).
 */
export function subagentActivity(groups: readonly SubagentItem[], running: boolean): string {
  const items = groups.flatMap((g) => g.items);
  const count = allTools(items).length;
  if (!running) {
    const last = items.findLast((i) => i.kind === 'agent');
    if (count === 0 && last?.kind === 'agent') return last.text.trim().split('\n')[0] ?? '';
    return `${String(count)} tool call${count === 1 ? '' : 's'}`;
  }
  const last = items.at(-1);
  if (last?.kind === 'tool') return last.toolCall.command ?? last.toolCall.title;
  if (last?.kind === 'thought') return 'Thinking…';
  if (last?.kind === 'agent') return 'Writing its answer…';
  return 'Starting…';
}
