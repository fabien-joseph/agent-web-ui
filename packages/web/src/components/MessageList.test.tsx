import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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
