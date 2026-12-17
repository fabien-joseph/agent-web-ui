import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MessageList } from './MessageList.tsx';

const noop = (): void => undefined;

describe('MessageList agent notices', () => {
  it('renders Info/Warning/Error without messageId as a notice', () => {
    render(
      <MessageList
        items={[
          { kind: 'agent', id: '1', text: 'Info: Operation cancelled by user' },
          { kind: 'agent', id: '2', text: 'Error: boom' },
        ]}
        onAnswer={noop}
      />,
    );
    const [info, error] = screen.getAllByTestId('agent-message');
    expect(info).toHaveAttribute('data-variant', 'notice');
    expect(info).toHaveTextContent('Info: Operation cancelled by user');
    expect(error).toHaveClass('agent-notice-error');
  });

  it('keeps normal rendering with a messageId or other text', () => {
    render(
      <MessageList
        items={[
          { kind: 'agent', id: '1', text: 'Info: from the model', messageId: 'm1' },
          { kind: 'agent', id: '2', text: 'Information is **power**' },
        ]}
        onAnswer={noop}
      />,
    );
    for (const el of screen.getAllByTestId('agent-message')) {
      expect(el).not.toHaveAttribute('data-variant');
    }
  });

  it('labels interrupted tool calls', () => {
    const toolCall = {
      id: 't',
      title: 'T',
      kind: 'other' as const,
      status: 'in_progress' as const,
      content: [],
      locations: [],
    };
    render(
      <MessageList
        items={[
          { kind: 'tool', id: '1', toolCall, interrupted: 'cancelled' },
          { kind: 'tool', id: '2', toolCall, interrupted: 'error' },
        ]}
        onAnswer={noop}
      />,
    );
    expect(screen.getByText('cancelled')).toBeInTheDocument();
    expect(screen.getByText('interrupted')).toBeInTheDocument();
  });
});

const baseTool = {
  id: 't',
  title: 'Edit a.ts',
  kind: 'edit' as const,
  status: 'completed' as const,
  content: [{ type: 'text' as const, text: 'details' }],
  locations: [],
};
const toolItem = (status: 'pending' | 'in_progress' | 'completed' | 'failed', id = '1') => ({
  kind: 'tool' as const,
  id,
  toolCall: { ...baseTool, status },
});
const toggle = () => screen.getByRole('button', { name: /Edit a\.ts/ });

describe('tool call cards', () => {
  it.each([
    ['completed', 'false'],
    ['pending', 'false'],
    ['in_progress', 'false'],
    ['failed', 'false'],
  ] as const)(
    '%s tool call: expanded=%s by default (never opens by itself)',
    (status, expanded) => {
      render(<MessageList items={[toolItem(status)]} onAnswer={noop} />);
      expect(toggle()).toHaveAttribute('aria-expanded', expanded);
    },
  );

  it('does not open when the status changes', () => {
    const { rerender } = render(<MessageList items={[toolItem('pending')]} onAnswer={noop} />);
    rerender(<MessageList items={[toolItem('completed')]} onAnswer={noop} />);
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
  });

  it('can be toggled by the user', async () => {
    render(<MessageList items={[toolItem('completed')]} onAnswer={noop} />);
    await userEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
  });

  it('stays collapsed when a permission request covers the same call', () => {
    render(
      <MessageList
        items={[
          toolItem('pending'),
          {
            kind: 'permission',
            id: '2',
            requestId: 'r',
            request: { toolCall: { id: 't' }, options: [] },
            status: 'pending',
            chosenOptionId: null,
          },
        ]}
        onAnswer={noop}
      />,
    );
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
  });

  it('collapses interrupted calls and shows no toggle without content', () => {
    render(
      <MessageList
        items={[
          { ...toolItem('in_progress'), interrupted: 'cancelled' },
          { kind: 'tool', id: '2', toolCall: { ...baseTool, id: 'u', title: 'Bare', content: [] } },
        ]}
        onAnswer={noop}
      />,
    );
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /Bare/ })).toBeNull();
  });
});

describe('streaming and actions', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const agent = { kind: 'agent' as const, id: '1', text: 'Some **answer**', messageId: 'm' };

  it('copies the Markdown source of a finished message', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<MessageList items={[agent]} onAnswer={noop} />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy response' }));
    expect(writeText).toHaveBeenCalledWith('Some **answer**');
    expect(await screen.findByText('Copied')).toBeInTheDocument();
  });

  it('survives a failing clipboard', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    render(<MessageList items={[agent]} onAnswer={noop} />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy response' }));
    expect(screen.queryByText('Copied')).toBeNull();
  });

  it('streams the last message during a turn, without actions', () => {
    render(<MessageList items={[agent]} onAnswer={noop} turnActive />);
    expect(screen.getByTestId('agent-message')).toHaveClass('streaming');
    expect(screen.queryByRole('button', { name: 'Copy response' })).toBeNull();
    expect(screen.queryByTestId('working')).toBeNull();
  });

  it('shows the working indicator when nothing streams', () => {
    render(
      <MessageList items={[{ kind: 'user', id: '1', text: 'hi' }]} onAnswer={noop} turnActive />,
    );
    expect(screen.getByTestId('working')).toBeInTheDocument();
  });

  it('shimmers the label of the thought being streamed', async () => {
    render(
      <MessageList
        items={[{ kind: 'thought', id: '1', text: 'hmm' }]}
        onAnswer={noop}
        turnActive
      />,
    );
    expect(screen.getByText('Thinking…')).toHaveClass('shimmer');
    const toggleThought = screen.getByRole('button', { name: /Thinking/ });
    expect(toggleThought).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggleThought);
    expect(toggleThought).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('MessageList user images', () => {
  const images = [
    { mimeType: 'image/png' as const, data: 'AAAA' },
    { mimeType: 'image/jpeg' as const, data: 'BBBB' },
  ];

  it('renders thumbnails and text', () => {
    render(
      <MessageList items={[{ kind: 'user', id: '1', text: 'look', images }]} onAnswer={noop} />,
    );
    const thumbs = screen.getAllByTestId('user-image');
    expect(thumbs).toHaveLength(2);
    expect(thumbs[0]).toHaveAttribute('src', 'data:image/png;base64,AAAA');
    expect(screen.getByTestId('user-message')).toHaveTextContent('look');
  });

  it('shows only the images when the text is empty', () => {
    render(<MessageList items={[{ kind: 'user', id: '1', text: '', images }]} onAnswer={noop} />);
    expect(screen.queryByTestId('user-message')).toBeNull();
    expect(screen.getAllByTestId('user-image')).toHaveLength(2);
  });

  it('opens a lightbox, navigates with arrows and closes with Escape', async () => {
    render(<MessageList items={[{ kind: 'user', id: '1', text: 'x', images }]} onAnswer={noop} />);
    const opener = screen.getByRole('button', { name: 'Open image 1' });
    await userEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Image preview' });
    expect(dialog).toHaveFocus();
    expect(screen.getByAltText('Image 1 of 2')).toHaveAttribute(
      'src',
      'data:image/png;base64,AAAA',
    );
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByAltText('Image 2 of 2')).toHaveAttribute(
      'src',
      'data:image/jpeg;base64,BBBB',
    );
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('closes with the close button', async () => {
    render(<MessageList items={[{ kind: 'user', id: '1', text: 'x', images }]} onAnswer={noop} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open image 2' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('MessageList file mentions', () => {
  it('renders mentioned files as chips and leaves other @ tokens alone', () => {
    render(
      <MessageList
        items={[
          {
            kind: 'user',
            id: '1',
            text: 'compare @src/a.ts with @"my dir/b.ts" and @other',
            files: ['src/a.ts', 'my dir/b.ts'],
          },
        ]}
        onAnswer={noop}
      />,
    );
    const chips = screen.getAllByTestId('file-mention');
    expect(chips.map((c) => c.textContent)).toEqual(['src/a.ts', 'my dir/b.ts']);
    expect(screen.getByTestId('user-message')).toHaveTextContent(
      'compare src/a.ts with my dir/b.ts and @other',
    );
  });

  it('shows plain text without files', () => {
    render(<MessageList items={[{ kind: 'user', id: '1', text: 'hi @x' }]} onAnswer={noop} />);
    expect(screen.queryByTestId('file-mention')).toBeNull();
  });
});

describe('MessageList sub-agents', () => {
  const tool = (id: string, title: string, extra: object = {}) => ({
    id,
    title,
    kind: 'read' as const,
    status: 'completed' as const,
    content: [],
    locations: [],
    ...extra,
  });
  const items = [
    {
      kind: 'tool' as const,
      id: 'item-1',
      toolCall: tool('call_t', 'Explore the server', { kind: 'other', startedAgentId: 'a' }),
    },
    {
      kind: 'tool' as const,
      id: 'item-2',
      toolCall: tool('call_s', 'search_code_subagent', { kind: 'search', status: 'in_progress' }),
    },
    {
      kind: 'subagent' as const,
      id: 'item-3',
      agentId: 'a',
      seq: 6,
      items: [
        {
          kind: 'tool' as const,
          id: 'item-4',
          toolCall: tool('r1', 'Viewing app.ts', { agentId: 'a' }),
        },
        { kind: 'agent' as const, id: 'item-5', text: 'The server keeps state.', messageId: 'ma' },
      ],
    },
    {
      kind: 'subagent' as const,
      id: 'item-6',
      agentId: 'call_s',
      seq: 8,
      items: [
        {
          kind: 'tool' as const,
          id: 'item-7',
          toolCall: tool('r2', 'Viewing state.ts', { status: 'in_progress', agentId: 'call_s' }),
        },
      ],
    },
  ];

  it('shows each sub-agent as one card in place of the call that started it', () => {
    render(<MessageList items={items} onAnswer={noop} turnActive />);
    const cards = screen.getAllByTestId('subagent');
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent('Explore the server');
    expect(cards[1]).toHaveTextContent('search_code_subagent');
    expect(cards[1]).toHaveAttribute('data-status', 'in_progress');
    expect(screen.getAllByTestId('subagent-activity')[1]).toHaveTextContent('Viewing state.ts');
    // Nothing a sub-agent did is shown in the main flow.
    for (const el of screen.queryAllByTestId('tool-call')) {
      expect(el.closest('[data-testid="subagent"]')).not.toBeNull();
    }
    for (const el of screen.queryAllByTestId('agent-message')) {
      expect(el.closest('[data-testid="subagent"]')).not.toBeNull();
    }
  });

  it('opens a card to show what the sub-agent did, in order', async () => {
    render(<MessageList items={items} onAnswer={noop} turnActive={false} />);
    const [card] = screen.getAllByTestId('subagent');
    expect(card).toHaveAttribute('data-status', 'completed');
    const header = card?.querySelector('button.tool-header');
    expect(header).toHaveAttribute('aria-expanded', 'false');
    if (header) await userEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(card).toHaveTextContent('Viewing app.ts');
    expect(card).toHaveTextContent('The server keeps state.');
  });

  it('shows a sub-agent whose call is unknown on its own', () => {
    render(
      <MessageList
        items={[
          {
            kind: 'subagent',
            id: 'item-1',
            agentId: 'x',
            seq: 3,
            items: [{ kind: 'agent', id: 'item-2', text: 'Error: 400' }],
          },
        ]}
        onAnswer={noop}
      />,
    );
    const card = screen.getByTestId('subagent');
    expect(card).toHaveTextContent('Sub-agent');
    expect(card).toHaveAttribute('data-status', 'failed');
  });
});

describe('MessageList activity line', () => {
  const tool = (id: string, status: 'completed' | 'in_progress', command?: string) => ({
    kind: 'tool' as const,
    id,
    toolCall: {
      id,
      title: `Tool ${id}`,
      kind: 'execute' as const,
      status,
      content: [],
      locations: [],
      ...(command ? { command } : {}),
    },
  });
  const pending = {
    kind: 'permission' as const,
    id: 'item-4',
    requestId: 'r1',
    request: {
      toolCall: { id: 'x', title: 'npm test' },
      options: [{ id: 'a', label: 'Allow', kind: 'allow_once' as const }],
    },
    status: 'pending' as const,
    chosenOptionId: null,
  };

  it('folds actions in a row into one line that says what runs, and keeps a request in view', async () => {
    render(
      <MessageList
        items={[
          { kind: 'user', id: 'item-1', text: 'go' },
          tool('item-2', 'completed'),
          tool('item-3', 'in_progress', 'npm test'),
          pending,
        ]}
        onAnswer={noop}
        turnActive
      />,
    );
    const line = screen.getByTestId('activity');
    expect(line).toHaveAttribute('data-status', 'in_progress');
    expect(screen.getByTestId('activity-label')).toHaveTextContent('2 tool calls');
    expect(screen.getByTestId('activity-current')).toHaveTextContent('npm test');
    // The request comes after the folded line, outside of it.
    const request = screen.getByTestId('permission-request');
    expect(line.contains(request)).toBe(false);
    expect(line.compareDocumentPosition(request) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The line already says the agent works.
    expect(screen.queryByTestId('working')).toBeNull();

    const header = line.querySelector('button.tool-header');
    expect(header).toHaveAttribute('aria-expanded', 'false');
    if (header) await userEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(line.querySelectorAll('[data-testid="tool-call"]')).toHaveLength(2);
  });
});
