import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Tooltip } from './Tooltip.tsx';

describe('Tooltip', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = () => {
    render(
      <Tooltip content="Send the message">
        <button type="button">Go</button>
      </Tooltip>,
    );
    return screen.getByRole('button');
  };

  it('shows after a delay on hover and hides on leave', () => {
    const button = setup();
    fireEvent.mouseEnter(button);
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(450);
    });
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent('Send the message');
    expect(screen.getByRole('button')).toHaveAttribute('aria-describedby', tip.id);
    fireEvent.mouseLeave(button);
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(screen.getByRole('button')).not.toHaveAttribute('aria-describedby');
  });

  it('does not show if the pointer leaves before the delay', () => {
    const button = setup();
    fireEvent.mouseEnter(button);
    fireEvent.mouseLeave(button);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('shows on keyboard focus and hides on Escape', () => {
    const button = setup();
    act(() => {
      button.focus();
    });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('renders nothing extra without content', () => {
    render(
      <Tooltip content="">
        <button type="button">Go</button>
      </Tooltip>,
    );
    expect(screen.getByRole('button')).toBeInTheDocument();
  });
});
