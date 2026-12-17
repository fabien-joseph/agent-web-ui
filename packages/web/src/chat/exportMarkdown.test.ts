import { describe, expect, it } from 'vitest';
import { exportFileName, toMarkdown } from './exportMarkdown.ts';
import type { ChatItem } from './state.ts';

const meta = {
  title: 'Fix the bug',
  cwd: '/home/me/proj',
  agent: 'mock-agent 0.0.0',
  exportedAt: new Date(2026, 11, 5, 9, 7),
};

describe('toMarkdown', () => {
  it('writes the header and falls back to a default title', () => {
    const md = toMarkdown([], { ...meta, title: null });
    expect(md).toBe(
      '# Conversation\n\nAgent: mock-agent 0.0.0 · Folder: `/home/me/proj` · Date: 2026-12-05 09:07\n',
    );
    expect(toMarkdown([], meta)).toContain('# Fix the bug\n');
  });

  it('lists what was always allowed', () => {
    const md = toMarkdown([], {
      ...meta,
      grants: [
        { label: 'npm', kind: 'execute', at: 1 },
        { label: 'Edit a.ts', at: 2 },
      ],
    });
    expect(md).toContain('09:07\n\nAlways allowed: npm, Edit a.ts\n');
    expect(toMarkdown([], meta)).not.toContain('Always allowed');
  });

  it('quotes what each sub-agent did under the call that started it', () => {
    const toolCall = {
      kind: 'read' as const,
      status: 'completed' as const,
      content: [],
      locations: [],
    };
    const items: ChatItem[] = [
      { kind: 'user', id: 'item-1', text: 'go' },
      {
        kind: 'tool',
        id: 'item-2',
        toolCall: { ...toolCall, id: 'call_t', title: 'Explore the server', startedAgentId: 'a' },
      },
      {
        kind: 'subagent',
        id: 'item-3',
        agentId: 'a',
        seq: 6,
        items: [
          {
            kind: 'tool',
            id: 'item-4',
            toolCall: { ...toolCall, id: 'r1', title: 'Viewing app.ts' },
          },
          { kind: 'thought', id: 'item-5', text: 'hidden' },
          { kind: 'agent', id: 'item-6', text: 'It keeps state.\n\nIn memory.' },
        ],
      },
      {
        kind: 'subagent',
        id: 'item-7',
        agentId: 'orphan',
        seq: 9,
        items: [{ kind: 'agent', id: 'item-8', text: 'Error: 400' }],
      },
      { kind: 'agent', id: 'item-9', text: 'Done.' },
    ];
    const md = toMarkdown(items, meta);
    expect(md).toContain(
      [
        '## Agent',
        '> **Sub-agent** Explore the server\n>\n> > **Tool** Viewing app.ts — completed\n>\n> It keeps state.\n>\n> In memory.',
        '> **Sub-agent** Sub-agent\n>\n> Error: 400',
        'Done.',
      ].join('\n\n'),
    );
    expect(md).not.toContain('hidden');
  });

  it('names the attached files', () => {
    const md = toMarkdown(
      [
        {
          kind: 'user',
          id: '1',
          text: 'read',
          attachments: [
            { id: 'u', name: 'a b.pdf', mimeType: 'application/pdf', size: 1, kind: 'pdf' },
          ],
        },
      ],
      meta,
    );
    expect(md).toContain('## You\n\nread\n\n*[file: a b.pdf]*');
  });

  it('groups consecutive agent items and skips thoughts', () => {
    const items: ChatItem[] = [
      { kind: 'user', id: '1', text: 'hi @a.ts', files: ['a.ts'] },
      { kind: 'thought', id: '2', text: 'secret' },
      { kind: 'agent', id: '3', text: 'One' },
      { kind: 'agent', id: '4', text: 'Two', messageId: 'm' },
      { kind: 'user', id: '5', text: 'again' },
    ];
    const md = toMarkdown(items, meta);
    expect(md).not.toContain('secret');
    expect(md.match(/## Agent/g)).toHaveLength(1);
    expect(md.match(/## You/g)).toHaveLength(2);
    expect(md).toContain('## You\n\nhi @a.ts\n\n## Agent\n\nOne\n\nTwo\n\n## You\n\nagain\n');
  });

  it('uses a placeholder for images', () => {
    const md = toMarkdown(
      [{ kind: 'user', id: '1', text: 'look', images: [{ mimeType: 'image/png', data: 'AAAA' }] }],
      meta,
    );
    expect(md).toContain('*[image: image/png]*');
    expect(md).not.toContain('AAAA');
  });

  it('renders execute calls with the command and the last 50 output lines', () => {
    const output = Array.from({ length: 80 }, (_, i) => `line ${String(i + 1)}`).join('\n');
    const md = toMarkdown(
      [
        {
          kind: 'tool',
          id: '1',
          toolCall: {
            id: 't',
            title: 'Run tests',
            kind: 'execute',
            status: 'completed',
            content: [{ type: 'text', text: output }],
            locations: [],
            command: 'npm test',
          },
        },
      ],
      meta,
    );
    expect(md).toContain('> **Tool** npm test — completed');
    expect(md).toContain('```sh\nnpm test\n```');
    expect(md).toContain('line 80');
    expect(md).toContain('line 31');
    expect(md).not.toContain('line 30\n');
  });

  it('puts a tool call right after a user message under the agent heading', () => {
    const md = toMarkdown(
      [
        { kind: 'user', id: '1', text: 'run the tests' },
        {
          kind: 'tool',
          id: '2',
          toolCall: {
            id: 't',
            title: 'Run tests',
            kind: 'execute',
            status: 'completed',
            content: [],
            locations: [],
          },
        },
        { kind: 'agent', id: '3', text: 'All green.' },
      ],
      meta,
    );
    const you = md.indexOf('## You');
    const agent = md.indexOf('## Agent');
    expect(you).toBeGreaterThan(-1);
    expect(agent).toBeGreaterThan(you);
    expect(md.indexOf('Run tests')).toBeGreaterThan(agent);
    expect(md.match(/## Agent/g)).toHaveLength(1);
  });

  it('renders edits as a diff', () => {
    const md = toMarkdown(
      [
        {
          kind: 'tool',
          id: '1',
          toolCall: {
            id: 't',
            title: 'Edit a.ts',
            kind: 'edit',
            status: 'failed',
            content: [{ type: 'diff', path: 'a.ts', oldText: 'x', newText: 'y\nz' }],
            locations: [],
          },
        },
      ],
      meta,
    );
    expect(md).toContain('> **Tool** Edit a.ts — failed\n\n```diff\n-x\n+y\n+z\n```');
  });

  it('renders permissions and notices', () => {
    const request = {
      toolCall: { id: 't', title: 'Edit a.ts' },
      options: [{ id: 'o1', label: 'Allow', kind: 'allow_once' as const }],
    };
    const md = toMarkdown(
      [
        {
          kind: 'permission',
          id: '1',
          requestId: 'r',
          request,
          status: 'answered',
          chosenOptionId: 'o1',
        },
        {
          kind: 'permission',
          id: '2',
          requestId: 'r',
          request,
          status: 'dismissed',
          chosenOptionId: null,
        },
        {
          kind: 'permission',
          id: '3',
          requestId: 'r',
          request,
          status: 'pending',
          chosenOptionId: null,
        },
        { kind: 'notice', id: '4', level: 'error', text: 'Boom' },
      ],
      meta,
    );
    expect(md).toContain('> **Permission** Edit a.ts — Allow');
    expect(md).toContain('> **Permission** Edit a.ts — dismissed');
    expect(md).toContain('> **Permission** Edit a.ts — pending');
    expect(md).toContain('> Boom\n');
    expect(md.endsWith('\n')).toBe(true);
    expect(md).not.toMatch(/ \n/);
  });
});

describe('exportFileName', () => {
  it('slugifies the title and stamps the date', () => {
    const at = new Date(2026, 11, 5, 9, 7);
    expect(exportFileName('Fix the Bug! (été)', at)).toBe('fix-the-bug-ete-20261205-0907.md');
    expect(exportFileName(null, at)).toBe('conversation-20261205-0907.md');
  });
});
