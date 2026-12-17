import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AlertContext } from './AlertContext.tsx';

/** jsdom has no layout: give the text a height and its box a smaller one. */
function fakeHeights(content: number, box: number) {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(content);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(box);
}

describe('AlertContext', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a short message in full, without a button', () => {
    fakeHeights(40, 120);
    render(<AlertContext text="I need to edit a file." />);
    expect(screen.getByText('I need to edit a file.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('folds a long message to its end, and unfolds it on demand', async () => {
    fakeHeights(600, 120);
    render(<AlertContext text={'A long explanation.\n\nI need to edit a file.'} />);
    const text = screen.getByText('I need to edit a file.').closest('.alert-context-text');
    expect(text).toHaveAttribute('data-folded', 'true');
    const more = screen.getByRole('button', { name: 'Show all' });
    expect(more).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(more);
    expect(text).toHaveAttribute('data-expanded', 'true');
    expect(text).toHaveAttribute('data-folded', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(text).toHaveAttribute('data-folded', 'true');
  });
});
