import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { ThemeToggle } from './ThemeToggle.tsx';

describe('ThemeToggle', () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('shows the theme in use, and the choices on click', async () => {
    render(<ThemeToggle />);
    const button = screen.getByTestId('theme-toggle');
    expect(button).toHaveAccessibleName('Theme: System');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await userEvent.click(button);
    expect(screen.getByRole('menu', { name: 'Theme' })).toBeInTheDocument();
    const system = screen.getByRole('menuitemradio', { name: 'System' });
    expect(system).toHaveAttribute('aria-checked', 'true');
    expect(system).toHaveFocus();

    // Arrow keys move, Enter picks.
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('agent-web-ui.theme')).toBe('dark');
    expect(button).toHaveAccessibleName('Theme: Dark');
    expect(button).toHaveFocus();
  });

  it('closes on Escape without changing the theme', async () => {
    render(<ThemeToggle />);
    await userEvent.click(screen.getByTestId('theme-toggle'));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });
});
