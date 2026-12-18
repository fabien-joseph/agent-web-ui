import { describeAnswer, splitTemplatePrompt, type SessionGrant } from '@agent-web-ui/shared';
import type { ChatItem } from './state.ts';
import { indexSubagents, type SubagentItem } from './subagents.ts';

export interface ExportMeta {
  title: string | null;
  cwd: string;
  agent: string | null;
  exportedAt: Date;
  grants?: readonly SessionGrant[];
}

const MAX_OUTPUT_LINES = 50;

const pad = (n: number) => String(n).padStart(2, '0');

function dateParts(d: Date) {
  return {
    date: `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

/** A code fence longer than any backtick run in the content. */
function fence(body: string, info = ''): string {
  const longest = Math.max(2, ...(body.match(/`+/g) ?? []).map((run) => run.length));
  const ticks = '`'.repeat(longest + 1);
  return `${ticks}${info}\n${body}\n${ticks}`;
}

function lastLines(text: string): string {
  const lines = text.replace(/\s+$/, '').split('\n');
  if (lines.length <= MAX_OUTPUT_LINES) return lines.join('\n');
  return lines.slice(-MAX_OUTPUT_LINES).join('\n');
}

function singleLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function toolBlock(item: Extract<ChatItem, { kind: 'tool' }>): string {
  const { toolCall } = item;
  const label = singleLine(toolCall.command ?? toolCall.title);
  const parts = [`> **Tool** ${label} — ${toolCall.status}`];
  if (toolCall.kind === 'execute') {
    if (toolCall.command) parts.push(fence(toolCall.command, 'sh'));
    const output = toolCall.content
      .flatMap((c) => (c.type === 'text' ? [c.text] : []))
      .join('\n')
      .trim();
    if (output !== '') parts.push(fence(lastLines(output)));
  }
  for (const c of toolCall.content) {
    if (c.type !== 'diff') continue;
    const removed =
      c.oldText === null || c.oldText === '' ? [] : c.oldText.replace(/\n$/, '').split('\n');
    const added = c.newText.replace(/\n$/, '').split('\n');
    const body = [...removed.map((l) => `-${l}`), ...added.map((l) => `+${l}`)].join('\n');
    parts.push(fence(body, 'diff'));
  }
  return parts.join('\n\n');
}

function permissionBlock(item: Extract<ChatItem, { kind: 'permission' }>): string {
  const title = singleLine(item.request.toolCall.title ?? 'Permission request');
  let outcome: string;
  if (item.status === 'answered') {
    const option = item.request.options.find((o) => o.id === item.chosenOptionId);
    outcome = option?.label ?? 'answered';
  } else {
    outcome = item.status;
  }
  return `> **Permission** ${title} — ${outcome}`;
}

function questionBlock(item: Extract<ChatItem, { kind: 'question' }>): string {
  const outcome =
    item.answer !== null
      ? describeAnswer(item.request, item.answer)
      : item.status === 'pending'
        ? 'waiting'
        : 'no longer asked';
  return `> **Question** ${singleLine(item.request.message)} — ${singleLine(outcome)}`;
}

/** Prefixes every line, keeping empty lines inside the quote. */
function quote(text: string): string {
  return text
    .split('\n')
    .map((line) => (line === '' ? '>' : `> ${line}`))
    .join('\n');
}

/** A sub-agent's work, quoted under one heading, in its own order. */
function subagentBlock(groups: readonly SubagentItem[], title: string): string {
  const parts: string[] = [];
  for (const item of groups.flatMap((g) => g.items)) {
    if (item.kind === 'agent' && item.text.trim() !== '') parts.push(item.text.trim());
    else if (item.kind === 'tool') parts.push(toolBlock(item));
    else if (item.kind === 'permission') parts.push(permissionBlock(item));
  }
  return quote([`**Sub-agent** ${singleLine(title)}`, ...parts].join('\n\n'));
}

/** Renders the conversation as a Markdown document. */
export function toMarkdown(items: readonly ChatItem[], meta: ExportMeta): string {
  const { date, time } = dateParts(meta.exportedAt);
  const info = [
    meta.agent === null ? null : `Agent: ${meta.agent}`,
    `Folder: \`${meta.cwd}\``,
    `Date: ${date} ${time}`,
  ].filter((p) => p !== null);
  const blocks: string[] = [
    `# ${singleLine(meta.title ?? '') || 'Conversation'}`,
    info.join(' · '),
  ];
  if (meta.grants && meta.grants.length > 0) {
    blocks.push(`Always allowed: ${meta.grants.map((g) => singleLine(g.label)).join(', ')}`);
  }

  const subagents = indexSubagents(items);
  let section: 'user' | 'agent' | null = null;
  const heading = (kind: 'user' | 'agent') => {
    if (section === kind) return;
    section = kind;
    blocks.push(kind === 'user' ? '## You' : '## Agent');
  };

  for (const item of items) {
    switch (item.kind) {
      case 'user': {
        section = null;
        heading('user');
        const fromTemplate = splitTemplatePrompt(item.text);
        if (fromTemplate) {
          const quoted = fromTemplate.prompt.trim().replace(/^/gm, '> ');
          blocks.push(`> **Template: ${singleLine(fromTemplate.name)}**\n>\n${quoted}`);
        }
        const text = fromTemplate ? fromTemplate.text : item.text;
        if (text.trim() !== '') blocks.push(text.trim());
        for (const image of item.images ?? []) blocks.push(`*[image: ${image.mimeType}]*`);
        for (const file of item.attachments ?? [])
          blocks.push(`*[file: ${singleLine(file.name)}]*`);
        section = null;
        break;
      }
      case 'agent':
        heading('agent');
        if (item.text.trim() !== '') blocks.push(item.text.trim());
        break;
      case 'thought':
        break;
      // Done by the agent: under its heading, even before any text.
      case 'tool': {
        heading('agent');
        const groups = subagents.byParent.get(item.id);
        blocks.push(groups ? subagentBlock(groups, item.toolCall.title) : toolBlock(item));
        break;
      }
      case 'subagent':
        // With the call that started it, if known.
        if (subagents.parentOf.has(item.id)) break;
        heading('agent');
        blocks.push(subagentBlock([item], 'Sub-agent'));
        break;
      case 'permission':
        heading('agent');
        blocks.push(permissionBlock(item));
        break;
      case 'question':
        heading('agent');
        blocks.push(questionBlock(item));
        break;
      case 'notice':
        blocks.push(
          item.text
            .trim()
            .split('\n')
            .map((l) => `> ${l}`.trimEnd())
            .join('\n'),
        );
        break;
    }
  }
  return blocks.map((b) => b.replace(/[ \t]+$/gm, '')).join('\n\n') + '\n';
}

export function exportFileName(title: string | null, at: Date): string {
  const { date, time } = dateParts(at);
  const slug = (title ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/, '');
  return `${slug || 'conversation'}-${date.replaceAll('-', '')}-${time.replace(':', '')}.md`;
}

/** Saves text as a file through a temporary link. */
export function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}
