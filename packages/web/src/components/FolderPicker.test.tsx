import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DirectoryListing } from '../chat/state.ts';
import { FolderPicker } from './FolderPicker.tsx';

const LISTING: Record<string, DirectoryListing> = {
  '/work/': { path: '/work', entries: ['api', 'app', 'docs', '.git'] },
  '/work/api/': { path: '/work/api', entries: ['routes'] },
  '/nope/': { path: '/nope', entries: [], error: 'No such directory: /nope' },
};

function setup(props: { error?: { n: number; text: string } | null; initial?: string } = {}) {
  const onList = vi.fn();
  const onStart = vi.fn();
  const onCancel = vi.fn();
  function Host() {
    const [dirs] = useState(LISTING);
    return (
      <FolderPicker
        initialPath={props.initial ?? '/work'}
        directories={dirs}
        error={props.error ?? null}
        onList={onList}
        onStart={onStart}
        onCancel={onCancel}
      />
    );
  }
  render(<Host />);
  return { onList, onStart, onCancel };
}

const options = () => screen.queryAllByTestId('folder-option').map((o) => o.textContent);
const input = () => screen.getByTestId('folder-input');

async function listed() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 200));
  });
}

beforeEach(() => {
  localStorage.clear();
});

describe('FolderPicker', () => {
  it('is an accessible dialog prefilled with the folder and a slash', async () => {
    const { onList } = setup();
    expect(screen.getByRole('dialog', { name: 'Start a conversation in…' })).toHaveAttribute(
      'aria-modal',
      'true',
    );
    expect(input()).toHaveValue('/work/');
    expect(input()).toHaveFocus();
    await listed();
    expect(onList).toHaveBeenCalledWith('/work/', false);
    expect(options()).toEqual(['api', 'app', 'docs']);
  });

  it('filters by the typed prefix and shows hidden folders only for a dot', async () => {
    const { onList } = setup();
    await listed();
    await userEvent.type(input(), 'AP');
    expect(options()).toEqual(['api', 'app']);
    await userEvent.type(input(), '{Backspace}{Backspace}.');
    await listed();
    expect(onList).toHaveBeenLastCalledWith('/work/', true);
    expect(options()).toEqual(['.git']);
  });

  it('completes with Tab, moves with the arrows and lists the children', async () => {
    const { onList } = setup();
    await listed();
    await userEvent.type(input(), 'a');
    await userEvent.keyboard('{ArrowDown}{Tab}');
    expect(input()).toHaveValue('/work/api/');
    await listed();
    expect(onList).toHaveBeenLastCalledWith('/work/api/', false);
    expect(options()).toEqual(['routes']);
    await userEvent.click(screen.getByTestId('folder-option'));
    expect(input()).toHaveValue('/work/api/routes/');
  });

  it('starts with the trimmed path on Enter and closes on Escape', async () => {
    const { onStart, onCancel } = setup();
    await userEvent.type(input(), 'docs{Enter}');
    expect(onStart).toHaveBeenCalledWith('/work/docs');
    await userEvent.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('starts from the Start button and cancels from Cancel', async () => {
    const { onStart, onCancel } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith('/work');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('shows the server error for a missing parent', async () => {
    setup();
    await userEvent.clear(input());
    await userEvent.type(input(), '/nope/x');
    await listed();
    expect(screen.getByTestId('folder-error')).toHaveTextContent('No such directory: /nope');
  });

  it('shows the error of a failed start, only after starting', async () => {
    const onStart = vi.fn();
    const props = {
      initialPath: '/work',
      directories: LISTING,
      onList: vi.fn(),
      onStart,
      onCancel: vi.fn(),
    };
    const { rerender } = render(<FolderPicker {...props} error={{ n: 1, text: 'old error' }} />);
    expect(screen.getByTestId('folder-error')).toBeEmptyDOMElement();
    await userEvent.type(input(), 'docs{Enter}');
    rerender(<FolderPicker {...props} error={{ n: 2, text: 'Not a directory: /work/docs' }} />);
    expect(screen.getByTestId('folder-error')).toHaveTextContent('Not a directory: /work/docs');
    await userEvent.type(input(), 'x');
    expect(screen.getByTestId('folder-error')).toBeEmptyDOMElement();
  });

  it('lists recent folders while the input is unchanged and completes them', async () => {
    localStorage.setItem('agent-web-ui.recent-folders', JSON.stringify(['/srv/a', '/srv/b']));
    setup();
    await listed();
    const recent = screen.getAllByTestId('folder-recent');
    expect(recent.map((r) => r.textContent)).toEqual(['/srv/a', '/srv/b']);
    await userEvent.click(screen.getByText('/srv/b'));
    expect(input()).toHaveValue('/srv/b/');
    expect(screen.queryAllByTestId('folder-recent')).toHaveLength(0);
  });
});
