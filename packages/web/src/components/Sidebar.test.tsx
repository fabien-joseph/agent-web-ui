import type { ConversationSummary, PastSession } from '@agent-web-ui/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatRelativeTime } from '../format.ts';
import type { PastSessions } from '../chat/state.ts';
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

function setup(
  items: ConversationSummary[],
  currentId: string | null = 'a',
  pastSessions: PastSessions | null = null,
) {
  const handlers = {
    onNew: vi.fn(),
    onNewInFolder: vi.fn(),
    onOpen: vi.fn(),
    onClose: vi.fn(),
    onRename: vi.fn(),
    onListPast: vi.fn(),
    onResume: vi.fn(),
  };
  render(
    <Sidebar
      conversations={items}
      currentId={currentId}
      pastSessions={pastSessions}
      turnErrorCount={0}
      {...handlers}
    />,
  );
  return handlers;
}

const past = (id: string, title: string | null, cwd = '/home/me/project'): PastSession => ({
  sessionId: id,
  cwd,
  title,
  updatedAt: new Date(NOW - 5 * 60_000).toISOString(),
});
const HISTORY_KEY = 'agent-web-ui.history-open';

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

  describe('history', () => {
    const sessions: PastSessions = {
      supported: true,
      items: [past('s1', 'Fix login', '/home/me/api'), past('s2', null, '/work/web')],
    };

    it('is collapsed by default and does not list anything', () => {
      const { onListPast } = setup([conv('a', 'x')], 'a', sessions);
      expect(screen.getByTestId('history-toggle')).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryAllByTestId('past-session')).toHaveLength(0);
      expect(onListPast).not.toHaveBeenCalled();
    });

    it('expands, asks for the list and remembers the choice', async () => {
      const { onListPast } = setup([conv('a', 'x')], 'a', sessions);
      await userEvent.click(screen.getByTestId('history-toggle'));
      expect(screen.getByTestId('history-toggle')).toHaveAttribute('aria-expanded', 'true');
      expect(onListPast).toHaveBeenCalled();
      expect(localStorage.getItem(HISTORY_KEY)).toBe('true');
      const rows = screen.getAllByTestId('past-session');
      expect(rows).toHaveLength(2);
      expect(rows[0]).toHaveTextContent('Fix login');
      expect(rows[0]).toHaveTextContent('api · 5 min ago');
      expect(rows[1]).toHaveTextContent('Untitled session');
    });

    it('starts expanded when stored, and lists right away', () => {
      localStorage.setItem(HISTORY_KEY, 'true');
      const { onListPast } = setup([conv('a', 'x')], 'a', sessions);
      expect(onListPast).toHaveBeenCalled();
      expect(screen.getAllByTestId('past-session')).toHaveLength(2);
    });

    it('filters by title and folder', async () => {
      localStorage.setItem(HISTORY_KEY, 'true');
      setup([conv('a', 'x')], 'a', sessions);
      await userEvent.type(screen.getByLabelText('Search history'), 'LOGIN');
      expect(screen.getAllByTestId('past-session')).toHaveLength(1);
      await userEvent.clear(screen.getByLabelText('Search history'));
      await userEvent.type(screen.getByLabelText('Search history'), 'work');
      expect(screen.getAllByTestId('past-session')).toHaveLength(1);
      expect(screen.getByTestId('past-session')).toHaveTextContent('Untitled session');
    });

    it('resumes a session on click and shows a spinner on its row', async () => {
      localStorage.setItem(HISTORY_KEY, 'true');
      const { onResume } = setup([conv('a', 'x')], 'a', sessions);
      await userEvent.click(nth(screen.getAllByTestId('past-session'), 1));
      expect(onResume).toHaveBeenCalledWith('s2');
      expect(screen.getByTestId('past-session-loading')).toBeInTheDocument();
    });

    it('is hidden when the agent does not support it', () => {
      localStorage.setItem(HISTORY_KEY, 'true');
      setup([conv('a', 'x')], 'a', { supported: false, items: [] });
      expect(screen.queryByTestId('history-toggle')).not.toBeInTheDocument();
    });

    it('shows a loading state before the first answer', () => {
      localStorage.setItem(HISTORY_KEY, 'true');
      setup([conv('a', 'x')], 'a', null);
      expect(screen.getByText('Loading…')).toBeInTheDocument();
    });

    it('shows an empty state', () => {
      localStorage.setItem(HISTORY_KEY, 'true');
      setup([conv('a', 'x')], 'a', { supported: true, items: [] });
      expect(screen.getByText('No past sessions')).toBeInTheDocument();
    });
  });
});

describe('renaming a conversation', () => {
  it('opens a prefilled, selected input from the action', async () => {
    setup([conv('a', 'Old title')]);
    await userEvent.click(screen.getByTestId('rename-conversation'));
    const input = screen.getByTestId<HTMLInputElement>('rename-input');
    expect(input.value).toBe('Old title');
    expect(input).toHaveFocus();
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 9]);
    expect(screen.queryByTestId('rename-conversation')).toBeNull();
    expect(screen.queryByTestId('close-conversation')).toBeNull();
  });

  it('is empty for an untitled conversation', async () => {
    setup([conv('a', null)]);
    await userEvent.click(screen.getByTestId('rename-conversation'));
    expect(screen.getByTestId<HTMLInputElement>('rename-input').value).toBe('');
  });

  it('sends the new title on Enter', async () => {
    const h = setup([conv('a', 'Old')]);
    await userEvent.click(screen.getByTestId('rename-conversation'));
    await userEvent.keyboard('New name{Enter}');
    expect(h.onRename).toHaveBeenCalledWith('a', 'New name');
    expect(screen.queryByTestId('rename-input')).toBeNull();
  });

  it('cancels on Escape', async () => {
    const h = setup([conv('a', 'Old')]);
    await userEvent.click(screen.getByTestId('rename-conversation'));
    await userEvent.keyboard('New name{Escape}');
    expect(h.onRename).not.toHaveBeenCalled();
    expect(screen.queryByTestId('rename-input')).toBeNull();
  });

  it('saves on blur', async () => {
    const h = setup([conv('a', 'Old')]);
    await userEvent.click(screen.getByTestId('rename-conversation'));
    await userEvent.keyboard('Blurred');
    await userEvent.click(document.body);
    expect(h.onRename).toHaveBeenCalledWith('a', 'Blurred');
  });

  it('sends nothing when the title is unchanged', async () => {
    const h = setup([conv('a', 'Same')]);
    await userEvent.click(screen.getByTestId('rename-conversation'));
    await userEvent.keyboard('{Enter}');
    expect(h.onRename).not.toHaveBeenCalled();
  });

  it('opens on double-click and on F2', async () => {
    setup([conv('a', 'Old')]);
    await userEvent.dblClick(screen.getByTestId('conversation-title'));
    expect(screen.getByTestId('rename-input')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    screen.getByTestId('conversation-item').focus();
    await userEvent.keyboard('{F2}');
    expect(screen.getByTestId('rename-input')).toBeInTheDocument();
  });

  it('does not rename on double-click of another row on a narrow screen', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    try {
      setup([conv('a', 'Current'), conv('b', 'Other')], 'a');
      const other = screen.getByText('Other');
      await userEvent.dblClick(other);
      expect(screen.queryByTestId('rename-input')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('sends an empty title to go back to the automatic one', async () => {
    const h = setup([conv('a', 'Old')]);
    await userEvent.click(screen.getByTestId('rename-conversation'));
    await userEvent.clear(screen.getByTestId('rename-input'));
    await userEvent.keyboard('{Enter}');
    expect(h.onRename).toHaveBeenCalledWith('a', '');
  });

  it('does not open the conversation when clicking in the input', async () => {
    const h = setup([conv('a', 'One'), conv('b', 'Two')]);
    await userEvent.click(nth(screen.getAllByTestId('rename-conversation'), 1));
    await userEvent.click(screen.getByTestId('rename-input'));
    expect(h.onOpen).not.toHaveBeenCalled();
  });
});
