import type { PlanEntry } from '@agent-web-ui/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PlanPanel } from './PlanPanel.tsx';

const entries = (...statuses: PlanEntry['status'][]): PlanEntry[] =>
  statuses.map((status, i) => ({ content: `Step ${String(i + 1)}`, status }));

const header = () => screen.getByRole('button');

describe('PlanPanel', () => {
  it('shows the progress and the steps, open while work remains', () => {
    render(<PlanPanel entries={entries('completed', 'in_progress', 'pending')} />);
    expect(header()).toHaveTextContent('Plan');
    expect(header()).toHaveTextContent('1/3');
    expect(header()).toHaveAttribute('aria-expanded', 'true');
    const items = screen.getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      'Step 1 (done)',
      'Step 2 (in progress)',
      'Step 3 (to do)',
    ]);
  });

  it('folds by itself once every step is done', () => {
    const { rerender } = render(<PlanPanel entries={entries('completed', 'in_progress')} />);
    rerender(<PlanPanel entries={entries('completed', 'completed')} />);
    expect(header()).toHaveTextContent('Plan completed');
    expect(header()).toHaveTextContent('2/2');
    expect(header()).toHaveAttribute('aria-expanded', 'false');
  });

  it('remembers when the user closes it, and shows the current step', async () => {
    const { rerender } = render(<PlanPanel entries={entries('in_progress', 'pending')} />);
    await userEvent.click(header());
    expect(header()).toHaveAttribute('aria-expanded', 'false');
    rerender(<PlanPanel entries={entries('completed', 'in_progress')} />);
    expect(header()).toHaveAttribute('aria-expanded', 'false');
    expect(header()).toHaveTextContent('Step 2');
  });
});
