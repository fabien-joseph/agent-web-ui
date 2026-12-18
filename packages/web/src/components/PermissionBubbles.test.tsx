import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AlertItem, PermissionItem } from '../chat/permissions.ts';
import { PermissionBubbles } from './PermissionBubbles.tsx';

const item = (requestId: string, title: string): PermissionItem => ({
  kind: 'permission',
  id: `item-${requestId}`,
  requestId,
  status: 'pending',
  chosenOptionId: null,
  request: {
    toolCall: { id: `t-${requestId}`, title },
    options: [
      { id: 'once', label: 'Allow', kind: 'allow_once' },
      { id: 'always', label: 'Always allow', kind: 'allow_always' },
      { id: 'no', label: 'Reject', kind: 'reject_once' },
    ],
  },
});

const handlers = () => ({
  onAnswer: vi.fn(),
  onAnswerQuestion: vi.fn(),
  onShow: vi.fn(),
  onDismiss: vi.fn(),
});

describe('PermissionBubbles', () => {
  it('shows one request with quick answers and a way to the chat', async () => {
    const h = handlers();
    render(<PermissionBubbles requests={[item('p1', 'Edit a.ts')]} {...h} />);
    expect(screen.getByText('Permission requested')).toBeInTheDocument();
    expect(screen.getByText('Edit a.ts')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Always allow' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(h.onAnswer).toHaveBeenCalledWith('p1', 'no');
    await userEvent.click(screen.getByRole('button', { name: 'Show in chat' }));
    expect(h.onShow).toHaveBeenCalledWith('p1');
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(h.onDismiss).toHaveBeenCalledOnce();
  });

  it('folds several requests into one bubble that unfolds', async () => {
    const h = handlers();
    render(
      <PermissionBubbles requests={[item('p1', 'Edit a.ts'), item('p2', 'Edit b.ts')]} {...h} />,
    );
    const unfold = screen.getByRole('button', { name: /2 permission requests/ });
    expect(unfold).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Edit a.ts and 1 more')).toBeInTheDocument();
    // Folded: the list is there but inert (jsdom does not hide inert content from queries).
    expect(screen.getByRole('list').closest('[inert]')).not.toBeNull();

    await userEvent.click(unfold);
    expect(unfold).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('list').closest('[inert]')).toBeNull();
    expect(screen.getAllByTestId('bubble-request')).toHaveLength(2);
    await userEvent.click(screen.getAllByRole('button', { name: 'Allow' }).at(-1) ?? document.body);
    expect(h.onAnswer).toHaveBeenCalledWith('p2', 'once');
  });

  it('shows nothing without requests', () => {
    const { container } = render(<PermissionBubbles requests={[]} {...handlers()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('PermissionBubbles with questions', () => {
  const question = (requestId: string, quick: boolean): AlertItem => ({
    kind: 'question',
    id: requestId,
    requestId,
    status: 'pending',
    answer: null,
    request: {
      message: quick ? 'Red or blue?' : 'Your name?',
      fields: quick
        ? [{ kind: 'boolean', name: 'ok', required: false }]
        : [{ kind: 'text', name: 'name', required: true }],
    },
  });

  it('answers a quick question in place, and sends others to the chat', async () => {
    const h = handlers();
    const { unmount } = render(<PermissionBubbles requests={[question('q1', true)]} {...h} />);
    expect(screen.getByText('The agent asks')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(h.onAnswerQuestion).toHaveBeenCalledWith('q1', {
      action: 'accept',
      values: { ok: true },
    });
    unmount();

    render(<PermissionBubbles requests={[question('q2', false)]} {...h} />);
    await userEvent.click(screen.getByRole('button', { name: 'Answer' }));
    expect(h.onShow).toHaveBeenCalledWith('q2');
  });
});
