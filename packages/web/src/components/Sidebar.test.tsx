import type { ConversationSummary } from '@agent-web-ui/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatRelativeTime } from '../format.ts';
import { Sidebar } from './Sidebar.tsx';

const SIDEBAR_STORAGE_KEY = 'agent-web-ui.sidebar';

const NOW = Date.now();
const conv = (
  id: string,
  title: string | null,
  state: ConversationSummary['state'] = 'idle',
  ago = 0,
  cwd = '/home/me/project',
): ConversationSummary => ({ id, title, cwd, createdAt: 0, lastActivity: NOW - ago, state });

function setup(items: ConversationSummary[], currentId: string | null = 'a') {
  const handlers = { onNew: vi.fn(), onNewInFolder: vi.fn(), onOpen: vi.fn(), onClose: vi.fn() };
  render(<Sidebar conversations={items} currentId={currentId} {...handlers} />);
  return handlers;
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

function nth(list: HTMLElement[], index: number): HTMLElement {
  const element = list[index];
  if (!element) throw new Error('missing element');
  return element;
}

describe('formatRelativeTime', () => {
  it('uses coarse relative units, then a date', () => {
    expect(formatRelativeTime(NOW - 10_000, NOW)).toBe('just now');
    expect(formatRelativeTime(NOW - 5 * 60_000, NOW)).toBe('5 min ago');
    expect(formatRelativeTime(NOW - 2 * 3_600_000, NOW)).toBe('2 h ago');
    expect(formatRelativeTime(NOW - 3 * 86_400_000, NOW)).not.toMatch(/ago/);
  });
});

describe('Sidebar', () => {
  it('lists conversations and marks the shown one', () => {
    setup([conv('a', 'Fix bug', 'idle', 5 * 60_000), conv('b', null)]);
    expect(screen.getByRole('navigation', { name: 'Conversations' })).toBeInTheDocument();
    const items = screen.getAllByTestId('conversation-item');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveAttribute('aria-current', 'true');
    expect(items[0]).toHaveTextContent('Fix bug');
    expect(items[0]).toHaveTextContent('5 min ago');
    expect(items[1]).not.toHaveAttribute('aria-current');
    expect(items[1]).toHaveTextContent('New conversation');
  });

  it('shows the folder of each conversation and opens the folder picker', async () => {
    const handlers = setup([
      conv('a', 'Fix bug', 'idle', 5 * 60_000),
      conv('b', 'Other', 'idle', 0, '/srv/www/'),
    ]);
    const folders = screen.getAllByTestId('conversation-folder');
    expect(folders.map((f) => f.textContent)).toEqual(['project', 'www']);
    expect(nth(screen.getAllByTestId('conversation-item'), 0)).toHaveTextContent(
      'project · 5 min ago',
    );
    await userEvent.click(screen.getByTestId('new-in-folder'));
    expect(handlers.onNewInFolder).toHaveBeenCalledOnce();
  });

  it('shows the state of a conversation', () => {
    setup([conv('a', 'x', 'working'), conv('b', 'y', 'waiting_permission'), conv('c', 'z')]);
    expect(screen.getAllByTestId('conversation-working')).toHaveLength(1);
    expect(screen.getAllByTestId('conversation-waiting')).toHaveLength(1);
  });

  it('opens another conversation on click, and ignores the shown one', async () => {
    const { onOpen } = setup([conv('a', 'one'), conv('b', 'two')]);
    const items = screen.getAllByTestId('conversation-item');
    await userEvent.click(nth(items, 0));
    expect(onOpen).not.toHaveBeenCalled();
    await userEvent.click(nth(items, 1));
    expect(onOpen).toHaveBeenCalledWith('b');
  });

  it('asks before closing a busy conversation only', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    const { onClose } = setup([conv('a', 'idle one'), conv('b', 'busy', 'working')]);
    const closeButtons = screen.getAllByTestId('close-conversation');
    await userEvent.click(nth(closeButtons, 0));
    expect(confirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenLastCalledWith('a');

    await userEvent.click(nth(closeButtons, 1));
    expect(confirm).toHaveBeenCalledWith(
      'Close this conversation? Its current turn will be stopped.',
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(nth(closeButtons, 1));
    expect(onClose).toHaveBeenLastCalledWith('b');
  });

  it('starts a new conversation', async () => {
    const { onNew } = setup([]);
    await userEvent.click(screen.getByTestId('sidebar-new-conversation'));
    expect(onNew).toHaveBeenCalled();
  });

  it('collapses, expands, and remembers the choice', async () => {
    setup([conv('a', 'one')]);
    const nav = screen.getByTestId('sidebar');
    expect(nav).toHaveAttribute('data-open', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Hide sidebar' }));
    expect(nav).toHaveAttribute('data-open', 'false');
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('closed');
    await userEvent.click(screen.getByRole('button', { name: 'Show sidebar' }));
    expect(nav).toHaveAttribute('data-open', 'true');
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('open');
  });

  it('starts collapsed when the stored choice says so', () => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, 'closed');
    setup([]);
    expect(screen.getByTestId('sidebar')).toHaveAttribute('data-open', 'false');
  });
});
