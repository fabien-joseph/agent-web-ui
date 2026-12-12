import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { GrantsIndicator } from './GrantsIndicator.tsx';

describe('GrantsIndicator', () => {
  it('is hidden without grants', () => {
    render(<GrantsIndicator grants={[]} />);
    expect(screen.queryByTestId('grants')).not.toBeInTheDocument();
  });

  it('shows the count and lists the grants in a popover', async () => {
    render(
      <GrantsIndicator
        grants={[
          { label: 'npm', kind: 'execute', at: Date.now() },
          { label: 'Edit a.ts', kind: 'edit', at: Date.now() - 5 * 60_000 },
        ]}
      />,
    );
    const pill = screen.getByTestId('grants');
    expect(pill).toHaveTextContent('2 always allowed');
    expect(pill).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(pill);
    expect(pill).toHaveAttribute('aria-expanded', 'true');
    const pop = screen.getByRole('dialog', { name: 'Always allowed in this conversation' });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(pop).toHaveTextContent('npm');
    expect(pop).toHaveTextContent('execute');
    expect(pop).toHaveTextContent('just now');
    expect(pop).toHaveTextContent('5 min ago');
    expect(pop).toHaveTextContent('start a new conversation, to revoke');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes on an outside click', async () => {
    render(<GrantsIndicator grants={[{ label: 'npm', at: 1 }]} />);
    await userEvent.click(screen.getByTestId('grants'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await userEvent.click(document.body);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
