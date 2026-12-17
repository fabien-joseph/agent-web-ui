import type { AccountUsage as Usage } from '@agent-web-ui/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { chatReducer, initialChatState } from '../chat/state.ts';
import { AccountUsage } from './AccountUsage.tsx';

const NOW = Date.UTC(2026, 11, 18, 12);

const usage: Usage = {
  login: 'someone',
  quotas: [
    {
      id: 'chat',
      unlimited: false,
      entitlement: 200,
      used: 190,
      remainingPercent: 4.5,
      overage: 0,
      resetDate: '2027-01-01T00:00:00.000Z',
    },
    {
      id: 'completions',
      unlimited: true,
      entitlement: 0,
      used: 0,
      remainingPercent: 100,
      overage: 0,
    },
  ],
  updatedAt: NOW - 3 * 60_000,
};

describe('AccountUsage', () => {
  it('shows each quota with what is used, when it resets and how fresh it is', () => {
    render(<AccountUsage usage={usage} now={NOW} />);
    expect(screen.getByText('someone')).toBeInTheDocument();
    const [chat, completions] = screen.getAllByTestId('account-quota');
    expect(chat).toHaveTextContent('Chat190 / 200');
    expect(chat).toHaveClass('usage-danger');
    expect(chat).toHaveAccessibleName(/190 of 200 used · 4.5% left · resets/);
    expect(completions).toHaveTextContent('Unlimited');
    expect(screen.getByText(/updated 3 min ago/)).toHaveTextContent(/^Resets /);
  });

  it('is kept by the chat state when the server sends it', () => {
    const state = chatReducer(initialChatState, {
      type: 'server',
      message: { type: 'account_usage', usage },
    });
    expect(state.accountUsage).toBe(usage);
  });
});
