import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PermissionCard } from './PermissionCard.tsx';

const request = {
  toolCall: { id: 't1', title: 'Run ls' },
  options: [
    { id: 'a', label: 'Allow once', kind: 'allow_once' as const },
    { id: 'b', label: 'Always allow', kind: 'allow_always' as const },
    { id: 'r', label: 'Reject', kind: 'reject_once' as const },
  ],
};

describe('PermissionCard', () => {
  it('renders one button per option and calls the handler', async () => {
    const onAnswer = vi.fn();
    render(
      <PermissionCard
        requestId="r1"
        request={request}
        status="pending"
        chosenOptionId={null}
        onAnswer={onAnswer}
      />,
    );
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(screen.getByText('Run ls')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(onAnswer).toHaveBeenCalledWith('r1', 'r');
  });

  it('shows the programs and what Always allow covers', () => {
    render(
      <PermissionCard
        requestId="r1"
        request={{ ...request, commands: ['git', 'grep'] }}
        status="pending"
        chosenOptionId={null}
        onAnswer={vi.fn()}
      />,
    );
    expect(screen.getByTestId('permission-commands')).toHaveTextContent('gitgrep');
    expect(screen.getByTestId('permission-hint')).toHaveTextContent(
      'Always allow covers every git, grep command for this conversation.',
    );
  });

  it('shows no hint without commands or without an always option', () => {
    const { rerender } = render(
      <PermissionCard
        requestId="r1"
        request={request}
        status="pending"
        chosenOptionId={null}
        onAnswer={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('permission-hint')).not.toBeInTheDocument();
    rerender(
      <PermissionCard
        requestId="r1"
        request={{ ...request, commands: ['npm'], options: request.options.slice(0, 1) }}
        status="pending"
        chosenOptionId={null}
        onAnswer={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('permission-hint')).not.toBeInTheDocument();
    expect(screen.getByTestId('permission-commands')).toBeInTheDocument();
  });

  it('collapses to a summary once answered', async () => {
    render(
      <PermissionCard
        requestId="r1"
        request={request}
        status="answered"
        chosenOptionId="a"
        onAnswer={vi.fn()}
      />,
    );
    // Collapsed to one line; the options are gone and the details can be expanded.
    expect(screen.queryByRole('button', { name: /^Allow once$/ })).not.toBeInTheDocument();
    expect(screen.getByText('Answered: Allow once')).toBeInTheDocument();
    const summary = screen.getByRole('button', { expanded: false });
    await userEvent.click(summary);
    expect(summary).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows dismissed state and uses the known tool call', () => {
    render(
      <PermissionCard
        requestId="r1"
        request={{ ...request, toolCall: { id: 't1' } }}
        knownToolCall={{ id: 't1', title: 'Known title' }}
        status="dismissed"
        chosenOptionId={null}
        onAnswer={vi.fn()}
      />,
    );
    expect(screen.getByText('No longer needed')).toBeInTheDocument();
    expect(screen.getByText('Known title')).toBeInTheDocument();
  });
});
