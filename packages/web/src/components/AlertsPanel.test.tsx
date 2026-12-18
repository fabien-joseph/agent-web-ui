import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ChatItem } from '../chat/state.ts';
import { AlertsPanel, PanelToggle } from './AlertsPanel.tsx';

const options = [
  { id: 'once', label: 'Allow', kind: 'allow_once' as const },
  { id: 'always', label: 'Always allow', kind: 'allow_always' as const },
  { id: 'no', label: 'Reject', kind: 'reject_once' as const },
];

const items: ChatItem[] = [
  { kind: 'user', id: 'item-1', text: 'go' },
  { kind: 'agent', id: 'item-2', text: 'I need to **edit** two files.', messageId: 'm' },
  {
    kind: 'permission',
    id: 'item-3',
    requestId: 'p1',
    request: { toolCall: { id: 't1', title: 'Edit a.ts' }, options },
    status: 'answered',
    chosenOptionId: 'once',
  },
  {
    kind: 'permission',
    id: 'item-4',
    requestId: 'p2',
    request: { toolCall: { id: 't2', title: 'Edit b.ts' }, options },
    status: 'pending',
    chosenOptionId: null,
  },
];

describe('AlertsPanel', () => {
  it('shows waiting requests with their context, then answered ones', async () => {
    const onAnswer = vi.fn();
    const onShow = vi.fn();
    render(
      <AlertsPanel
        items={items}
        open
        onToggle={vi.fn()}
        onAnswer={onAnswer}
        onAnswerQuestion={vi.fn()}
        onShow={onShow}
      />,
    );
    const panel = screen.getByTestId('alerts-panel');
    expect(within(panel).getByTestId('alerts-count')).toHaveTextContent('1 waiting');
    const entry = within(panel).getByTestId('alert-entry');
    expect(within(entry).getByTestId('alert-context')).toHaveTextContent(
      'I need to edit two files.',
    );
    expect(within(entry).getByText('Edit b.ts')).toBeInTheDocument();
    await userEvent.click(within(entry).getByRole('button', { name: 'Always allow' }));
    expect(onAnswer).toHaveBeenCalledWith('p2', 'always');
    await userEvent.click(within(entry).getByRole('button', { name: 'Show in chat' }));
    expect(onShow).toHaveBeenCalledWith('p2');
    expect(within(panel).getByRole('region', { name: 'Answered' })).toHaveTextContent(
      'Answered: Allow',
    );
  });

  it('holds no cards while closed', () => {
    render(
      <AlertsPanel
        items={items}
        open={false}
        onToggle={vi.fn()}
        onAnswer={vi.fn()}
        onAnswerQuestion={vi.fn()}
        onShow={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('permission-request')).not.toBeInTheDocument();
  });

  it('explains what it is for when there is nothing yet', () => {
    render(
      <AlertsPanel
        items={[]}
        open
        onToggle={vi.fn()}
        onAnswer={vi.fn()}
        onAnswerQuestion={vi.fn()}
        onShow={vi.fn()}
      />,
    );
    expect(screen.getByText(/answer it without scrolling the chat/)).toBeInTheDocument();
  });
});

describe('PanelToggle', () => {
  it('counts the waiting requests while the panel is closed', () => {
    render(<PanelToggle open={false} pending={3} onToggle={vi.fn()} />);
    expect(screen.getByTestId('alerts-badge')).toHaveTextContent('3');
    expect(screen.getByRole('button', { name: 'Show requests (3 waiting)' })).toBeInTheDocument();
  });

  it('has no badge without requests', () => {
    render(<PanelToggle open={false} pending={0} onToggle={vi.fn()} />);
    expect(screen.queryByTestId('alerts-badge')).not.toBeInTheDocument();
  });
});
