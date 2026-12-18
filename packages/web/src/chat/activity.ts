import type { ChatItem } from './state.ts';
import { subagentActivity, subagentStatus, type SubagentIndex } from './subagents.ts';

/**
 * The conversation as shown: what the agent says on its own lines, and the
 * work it does in between (tool calls, sub-agents, thinking, answered
 * permissions) folded into one activity line when there are several.
 */
export type Segment =
  | { kind: 'item'; item: ChatItem }
  | {
      kind: 'activity';
      /** The first item's id: stable while the run grows. */
      id: string;
      items: ChatItem[];
    };

/** Copilot's short status lines ("Info: …"), sent without a messageId. */
const NOTICE_PATTERN = /^(Info|Warning|Error):\s/;

export function isNotice(item: ChatItem): boolean {
  return item.kind === 'agent' && item.messageId === undefined && NOTICE_PATTERN.test(item.text);
}

/** Work the agent does without talking to the user. */
function isActivity(item: ChatItem): boolean {
  switch (item.kind) {
    case 'tool':
    case 'subagent':
    case 'thought':
      return true;
    case 'permission':
      return item.status !== 'pending';
    case 'agent':
      return isNotice(item) && !item.text.startsWith('Error:');
    default:
      return false;
  }
}

/** Fewer consecutive actions than this stay on their own lines. */
export const MIN_GROUPED = 2;

/**
 * Splits the items into segments. A run of activity items (two or more)
 * becomes one segment; a pending permission inside it does not break it but
 * is shown right after it, so that it stays in view. Sub-agents shown with
 * the call that started them are left out (they are inside that call's card),
 * and so are the tool calls that ask a question (the question shows instead).
 */
export function segmentItems(items: readonly ChatItem[], subagents: SubagentIndex): Segment[] {
  const segments: Segment[] = [];
  let run: ChatItem[] = [];
  let held: ChatItem[] = [];
  const flush = () => {
    const first = run[0];
    if (first && run.length >= MIN_GROUPED) {
      segments.push({ kind: 'activity', id: first.id, items: run });
    } else {
      for (const item of run) segments.push({ kind: 'item', item });
    }
    for (const item of held) segments.push({ kind: 'item', item });
    run = [];
    held = [];
  };
  // A question is shown in place of the tool call that asks it (Copilot's ask_user).
  const asked = new Set(
    items.flatMap((i) => (i.kind === 'question' ? (i.request.toolCallId ?? []) : [])),
  );
  for (const item of items) {
    if (item.kind === 'subagent' && subagents.parentOf.has(item.id)) continue;
    if (item.kind === 'tool' && asked.has(item.toolCall.id)) continue;
    if (isActivity(item)) {
      run.push(item);
    } else if (item.kind === 'permission' && run.length > 0) {
      held.push(item);
    } else {
      flush();
      segments.push({ kind: 'item', item });
    }
  }
  flush();
  return segments;
}

export type ActivityStatus = 'in_progress' | 'completed';

export interface ActivitySummary {
  status: ActivityStatus;
  /** E.g. "3 sub-agents · 4 tool calls". */
  label: string;
  /** What is running now, if anything: shown while the group is folded. */
  current: string | null;
  /** How many tool calls or sub-agents failed. */
  failed: number;
}

const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? '' : 's'}`;

/**
 * Sums up a run of activity. It is in progress while one of its tool calls or
 * sub-agents runs, or while it ends the conversation and a turn goes on.
 */
export function summarizeActivity(
  items: readonly ChatItem[],
  subagents: SubagentIndex,
  turnActive: boolean,
  isLast: boolean,
  conversation: readonly ChatItem[],
): ActivitySummary {
  let tools = 0;
  let agents = 0;
  let failed = 0;
  let current: string | null = null;
  for (const item of items) {
    // Already counted with the call that started it.
    if (item.kind === 'subagent' && subagents.parentOf.has(item.id)) continue;
    if (item.kind === 'tool' || item.kind === 'subagent') {
      const groups = item.kind === 'subagent' ? [item] : (subagents.byParent.get(item.id) ?? null);
      let status: string;
      let label: string;
      if (groups) {
        agents += groups.length;
        const parent = item.kind === 'tool' ? item : undefined;
        status = subagentStatus(groups, parent, turnActive, conversation);
        const running = status === 'in_progress';
        const title = parent?.toolCall.title ?? 'Sub-agent';
        label = `${title}: ${subagentActivity(groups, running)}`;
      } else if (item.kind === 'tool') {
        tools++;
        status = item.interrupted
          ? 'interrupted'
          : item.toolCall.status === 'pending'
            ? 'in_progress'
            : item.toolCall.status;
        label = item.toolCall.command ?? item.toolCall.title;
      } else {
        continue;
      }
      if (status === 'failed') failed++;
      if (status === 'in_progress') current = label;
    } else if (item.kind === 'thought' && turnActive && isLast && item === items.at(-1)) {
      current = 'Thinking…';
    }
  }
  const parts = [
    agents > 0 ? plural(agents, 'sub-agent') : null,
    tools > 0 ? plural(tools, 'tool call') : null,
  ].filter((p) => p !== null);
  const running = current !== null || (turnActive && isLast);
  return {
    status: running ? 'in_progress' : 'completed',
    label: parts.length > 0 ? parts.join(' · ') : plural(items.length, 'step'),
    current: running ? (current ?? 'Working…') : null,
    failed,
  };
}
