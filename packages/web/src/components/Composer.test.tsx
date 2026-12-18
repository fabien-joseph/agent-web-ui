import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Composer } from './Composer.tsx';

const COMMANDS = [
  { name: 'usage', description: 'Show usage' },
  { name: 'review', description: 'Review changes', hint: 'additional instructions' },
  { name: 'compact', description: 'Compact the context', hint: 'focus instructions' },
];

const setup = (
  props: {
    busy?: boolean;
    disabled?: boolean;
    imagesSupported?: boolean;
    commands?: typeof COMMANDS;
  } = {},
) => {
  const onSend = vi.fn();
  const onStop = vi.fn();
  render(
    <Composer
      onSend={onSend}
      onStop={onStop}
      busy={props.busy ?? false}
      disabled={props.disabled ?? false}
      imagesSupported={props.imagesSupported ?? false}
      commands={props.commands ?? []}
    />,
  );
  return { onSend, onStop, input: screen.getByLabelText('Message') };
};

describe('Composer', () => {
  it('moves Ctrl+Left from the start of a line to the end of the line above', () => {
    const { input } = setup();
    const area = input as HTMLTextAreaElement;
    fireEvent.change(area, { target: { value: 'Tell me:\n- the languages' } });
    area.setSelectionRange(9, 9);
    fireEvent.keyDown(area, { key: 'ArrowLeft', ctrlKey: true });
    expect([area.selectionStart, area.selectionEnd]).toEqual([8, 8]);
    // With Shift, the selection grows to the end of the line above.
    area.setSelectionRange(9, 12, 'backward');
    fireEvent.keyDown(area, { key: 'ArrowLeft', ctrlKey: true, shiftKey: true });
    expect([area.selectionStart, area.selectionEnd]).toEqual([8, 12]);
    // A forward selection ending at a line start shrinks back over the line break.
    area.setSelectionRange(2, 9, 'forward');
    fireEvent.keyDown(area, { key: 'ArrowLeft', ctrlKey: true, shiftKey: true });
    expect([area.selectionStart, area.selectionEnd]).toEqual([2, 8]);
    area.setSelectionRange(9, 9);
    fireEvent.keyDown(area, { key: 'ArrowLeft', ctrlKey: true, shiftKey: true });
    expect([area.selectionStart, area.selectionEnd]).toEqual([8, 9]);
    // Elsewhere in a line, the browser's own move is kept.
    area.setSelectionRange(12, 12);
    const kept = fireEvent.keyDown(area, { key: 'ArrowLeft', ctrlKey: true });
    expect(kept).toBe(true);
  });

  it('gives back a refused message, and forgets a taken one', async () => {
    const onSend = vi.fn();
    const view = (echoes: number, refusals: number, shown = 1) => (
      <Composer
        onSend={onSend}
        onStop={vi.fn()}
        busy={false}
        disabled={false}
        promptEchoes={echoes}
        promptRefusals={refusals}
        conversationShown={shown}
      />
    );
    const { rerender } = render(view(0, 0));
    const input = screen.getByLabelText('Message');
    await userEvent.type(input, '/yolo{Enter}');
    expect(input).toHaveValue('');
    rerender(view(0, 1));
    expect(input).toHaveValue('/yolo');

    // Answers come in the order sent: the first is taken, the second refused.
    await userEvent.clear(input);
    await userEvent.type(input, 'first{Enter}');
    await userEvent.type(input, 'second{Enter}');
    rerender(view(1, 1));
    expect(input).toHaveValue('');
    rerender(view(1, 2));
    expect(input).toHaveValue('second');

    // Another conversation shown: messages in flight are forgotten.
    await userEvent.clear(input);
    await userEvent.type(input, 'lost{Enter}');
    rerender(view(1, 2, 2));
    rerender(view(1, 3, 2));
    expect(input).toHaveValue('');
  });

  it('sends on Enter and clears the input', async () => {
    const { onSend, input } = setup();
    await userEvent.type(input, 'hello{Enter}');
    expect(onSend).toHaveBeenCalledWith('hello', []);
    expect(input).toHaveValue('');
  });

  it('does not send on Shift+Enter', async () => {
    const { onSend, input } = setup();
    await userEvent.type(input, 'a{Shift>}{Enter}{/Shift}b');
    expect(onSend).not.toHaveBeenCalled();
    expect(input).toHaveValue('a\nb');
  });

  it('does not send blank prompts', async () => {
    const { onSend, input } = setup();
    await userEvent.type(input, '   {Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSend).not.toHaveBeenCalled();
  });

  it('sends with the Send button', async () => {
    const { onSend, input } = setup();
    await userEvent.type(input, 'yo');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSend).toHaveBeenCalledWith('yo', []);
  });

  it('disables Send while the input is empty', async () => {
    const { input } = setup();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await userEvent.type(input, 'x');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  it('renders the toolbar and the usage indicator', () => {
    render(
      <Composer
        onSend={vi.fn()}
        onStop={vi.fn()}
        busy={false}
        disabled={false}
        usage={{ usedTokens: 15_360, contextSize: 128_000 }}
        toolbar={<span>tools</span>}
      />,
    );
    expect(screen.getByText('tools')).toBeInTheDocument();
    expect(screen.getByTestId('usage')).toHaveAttribute('aria-valuenow', '12');
  });

  it('is disabled when disabled', () => {
    const { input } = setup({ disabled: true });
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('shows Stop while busy and the input is empty', async () => {
    const { onStop, input } = setup({ busy: true });
    expect(input).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(onStop).toHaveBeenCalledOnce();
  });

  it('sends a message during a turn, to redirect the agent', async () => {
    const { onSend, onStop, input } = setup({ busy: true });
    expect(input).toHaveAttribute('placeholder', 'Redirect the agent (Enter to send)');
    await userEvent.type(input, 'use tabs instead');
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    expect(onSend).toHaveBeenCalledWith('use tabs instead', []);
    expect(onStop).not.toHaveBeenCalled();
  });
});

describe('Composer image attachments', () => {
  const png = (name = 'a.png', type = 'image/png', size?: number) => {
    const file = new File(['hello'], name, { type });
    if (size !== undefined) Object.defineProperty(file, 'size', { value: size });
    return file;
  };
  const HELLO_B64 = 'aGVsbG8=';
  let revoke = vi.fn();

  beforeEach(() => {
    let n = 0;
    URL.createObjectURL = vi.fn(() => `blob:test/${String(n++)}`);
    revoke = vi.fn();
    URL.revokeObjectURL = revoke;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const attach = (files: File | File[]) =>
    userEvent.upload(screen.getByTestId('attach-input'), files);

  it('hides the attach button when images are not supported', () => {
    setup();
    expect(screen.queryByRole('button', { name: 'Attach images' })).toBeNull();
  });

  it('shows the attach button when supported', () => {
    setup({ imagesSupported: true });
    expect(screen.getByRole('button', { name: 'Attach images' })).toBeInTheDocument();
  });

  it('attaches via the file input and sends an image-only prompt without the data prefix', async () => {
    const { onSend, input } = setup({ imagesSupported: true });
    await attach(png());
    expect(await screen.findAllByTestId('attachment')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
    input.focus();
    await userEvent.keyboard('{Enter}');
    expect(onSend).toHaveBeenCalledWith('', [{ mimeType: 'image/png', data: HELLO_B64 }]);
    expect(screen.queryByTestId('attachment')).toBeNull();
    // Kept until the server takes the message (here: until unmounted).
    expect(revoke).not.toHaveBeenCalled();
    cleanup();
    expect(revoke).toHaveBeenCalledWith('blob:test/0');
  });

  it('attaches pasted images and leaves plain text pastes alone', async () => {
    const { input } = setup({ imagesSupported: true });
    const file = png('p.png');
    const event = fireEvent.paste(input, { clipboardData: { files: [file], types: ['Files'] } });
    expect(event).toBe(false);
    expect(await screen.findAllByTestId('attachment')).toHaveLength(1);
    const text = fireEvent.paste(input, { clipboardData: { files: [], types: ['text/plain'] } });
    expect(text).toBe(true);
  });

  it('attaches dropped images and shows the drop state', async () => {
    setup({ imagesSupported: true });
    const form = screen.getByRole('button', { name: 'Send' }).closest('form');
    if (!form) throw new Error('no form');
    const dataTransfer = { types: ['Files'], files: [png()] };
    fireEvent.dragEnter(form, { dataTransfer });
    expect(screen.getByText('Drop images here')).toBeInTheDocument();
    fireEvent.drop(form, { dataTransfer });
    expect(await screen.findAllByTestId('attachment')).toHaveLength(1);
    expect(screen.queryByText('Drop images here')).toBeNull();
  });

  it('rejects unsupported types', async () => {
    setup({ imagesSupported: true });
    const input = screen.getByTestId('attach-input');
    fireEvent.change(input, { target: { files: [png('image.bmp', 'image/bmp')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('image.bmp: unsupported type');
    expect(screen.queryByTestId('attachment')).toBeNull();
  });

  it('rejects images that are too big', async () => {
    setup({ imagesSupported: true });
    await attach(png('photo.png', 'image/png', 5 * 1024 * 1024 + 1));
    expect(await screen.findByRole('alert')).toHaveTextContent('photo.png is larger than 5 MB');
  });

  it('rejects images beyond the per-message limit', async () => {
    setup({ imagesSupported: true });
    await attach([1, 2, 3, 4, 5, 6].map((n) => png(`i${String(n)}.png`)));
    await waitFor(() => {
      expect(screen.getAllByTestId('attachment')).toHaveLength(5);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('At most 5 images per message');
  });

  it('keeps the limit when images are added again before the first ones are read', async () => {
    setup({ imagesSupported: true });
    const input = screen.getByTestId('attach-input');
    fireEvent.change(input, { target: { files: [1, 2, 3].map((n) => png(`a${String(n)}.png`)) } });
    fireEvent.change(input, { target: { files: [4, 5, 6].map((n) => png(`b${String(n)}.png`)) } });
    await waitFor(() => {
      expect(screen.getAllByTestId('attachment')).toHaveLength(5);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getAllByTestId('attachment')).toHaveLength(5);
  });

  it('removes an attachment', async () => {
    setup({ imagesSupported: true });
    await attach(png());
    await screen.findByTestId('attachment');
    await userEvent.click(screen.getByRole('button', { name: 'Remove image 1' }));
    expect(screen.queryByTestId('attachment')).toBeNull();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('refuses pasted images when unsupported, then hides the notice', async () => {
    const { input } = setup();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.paste(input, { clipboardData: { files: [png()], types: ['Files'] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('This agent does not accept images');
    expect(screen.queryByTestId('attachment')).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Composer history', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('recalls sent messages with ↑ and ↓, then the draft', async () => {
    const { input } = setup();
    await userEvent.type(input, 'first{Enter}');
    await userEvent.type(input, 'second{Enter}');
    await userEvent.type(input, 'draft');
    await userEvent.keyboard('{ArrowUp}');
    expect(input).toHaveValue('second');
    await userEvent.keyboard('{ArrowUp}');
    expect(input).toHaveValue('first');
    await userEvent.keyboard('{ArrowUp}');
    expect(input).toHaveValue('first');
    await userEvent.keyboard('{ArrowDown}');
    expect(input).toHaveValue('second');
    await userEvent.keyboard('{ArrowDown}');
    expect(input).toHaveValue('draft');
  });

  it('moves the caret inside a multi-line message instead of recalling', async () => {
    const { input } = setup();
    await userEvent.type(input, 'sent{Enter}');
    await userEvent.type(input, 'line one{Shift>}{Enter}{/Shift}line two');
    await userEvent.keyboard('{ArrowUp}');
    expect(input).toHaveValue('line one\nline two');
    // From the first line, ↑ recalls.
    (input as HTMLTextAreaElement).setSelectionRange(2, 2);
    await userEvent.keyboard('{ArrowUp}');
    expect(input).toHaveValue('sent');
  });

  it('keeps the history after a remount', async () => {
    const first = setup();
    await userEvent.type(first.input, 'remember me{Enter}');
    document.body.innerHTML = '';
    const { input } = setup();
    await userEvent.click(input);
    await userEvent.keyboard('{ArrowUp}');
    expect(input).toHaveValue('remember me');
  });
});

describe('Composer slash commands', () => {
  const withCommands = () => setup({ commands: COMMANDS });
  const names = () =>
    screen.getAllByTestId('command-option').map((o) => o.getAttribute('aria-label'));

  it('shows no menu without commands', async () => {
    const { input } = setup();
    await userEvent.type(input, '/');
    expect(screen.queryByTestId('command-menu')).toBeNull();
  });

  it('opens on "/" with every command and filters while typing', async () => {
    const { input } = withCommands();
    await userEvent.type(input, '/');
    expect(names()).toEqual(['/usage', '/review', '/compact']);
    expect(input).toHaveAttribute('aria-expanded', 'true');
    await userEvent.type(input, 're');
    expect(names()).toEqual(['/review']);
  });

  it('ranks prefix matches before substring and description matches', async () => {
    const { input } = withCommands();
    await userEvent.type(input, '/c');
    expect(names()).toEqual(['/compact', '/review']);
  });

  it('moves the active row with wrap-around and leaves the history alone', async () => {
    const { onSend, input } = withCommands();
    await userEvent.type(input, 'old{Enter}');
    onSend.mockClear();
    await userEvent.type(input, '/');
    const selected = () =>
      screen
        .getAllByTestId('command-option')
        .findIndex((o) => o.getAttribute('aria-selected') === 'true');
    expect(selected()).toBe(0);
    await userEvent.keyboard('{ArrowUp}');
    expect(selected()).toBe(2);
    await userEvent.keyboard('{ArrowDown}');
    expect(selected()).toBe(0);
    await userEvent.keyboard('{ArrowDown}');
    expect(selected()).toBe(1);
    expect(input).toHaveValue('/');
  });

  it('completes on Enter without sending, then sends on the next Enter', async () => {
    const { onSend, input } = withCommands();
    await userEvent.type(input, '/re{Enter}');
    expect(onSend).not.toHaveBeenCalled();
    expect(input).toHaveValue('/review ');
    expect(screen.queryByTestId('command-menu')).toBeNull();
    // Continue typing at the caret the completion left (type() would move it).
    await userEvent.keyboard('now{Enter}');
    expect(onSend).toHaveBeenCalledWith('/review now', []);
  });

  it('completes the active row on Tab', async () => {
    const { input } = withCommands();
    await userEvent.type(input, '/{ArrowDown}{Tab}');
    expect(input).toHaveValue('/review ');
  });

  it('closes on Escape, sends on Enter, and reopens when the token changes', async () => {
    const { onSend, input } = withCommands();
    await userEvent.type(input, '/re{Escape}');
    expect(screen.queryByTestId('command-menu')).toBeNull();
    await userEvent.type(input, 'v');
    expect(screen.getByTestId('command-menu')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}{Enter}');
    expect(onSend).toHaveBeenCalledWith('/rev', []);
  });

  it('completes on click', async () => {
    const { input } = withCommands();
    await userEvent.type(input, '/');
    await userEvent.click(screen.getByRole('option', { name: '/compact' }));
    expect(input).toHaveValue('/compact ');
  });

  it('closes once a space follows the command', async () => {
    const { input } = withCommands();
    await userEvent.type(input, '/review');
    expect(screen.getByTestId('command-menu')).toBeInTheDocument();
    await userEvent.type(input, ' ');
    expect(screen.queryByTestId('command-menu')).toBeNull();
  });

  it('mentions commands in the placeholder only when there are some', () => {
    withCommands();
    expect(screen.getByLabelText('Message')).toHaveAttribute(
      'placeholder',
      expect.stringContaining('/ for commands'),
    );
  });
});

describe('Composer file mentions', () => {
  const ENTRIES = ['src/main.ts', 'src/util/main.test.ts', 'my dir/notes.md'];

  const renderMentions = (initial: { query: string; entries: string[] } | null = null) => {
    const onSend = vi.fn();
    const onSearchFiles = vi.fn();
    const ui = (results: typeof initial) => (
      <Composer
        onSend={onSend}
        onStop={vi.fn()}
        busy={false}
        disabled={false}
        onSearchFiles={onSearchFiles}
        fileResults={results}
      />
    );
    const view = render(ui(initial));
    const answer = (query: string, entries = ENTRIES) => {
      view.rerender(ui({ query, entries }));
    };
    return { onSend, onSearchFiles, answer, input: screen.getByLabelText('Message') };
  };
  const options = () =>
    screen.getAllByTestId('file-option').map((o) => o.getAttribute('aria-label'));

  it('searches (debounced) when the caret follows an @', async () => {
    const { onSearchFiles, input } = renderMentions();
    await userEvent.type(input, 'look at @ma');
    await waitFor(() => {
      expect(onSearchFiles).toHaveBeenCalledWith('ma');
    });
    expect(onSearchFiles).not.toHaveBeenCalledWith('m');
  });

  it('does not search for an @ inside a word', async () => {
    const { onSearchFiles, input } = renderMentions();
    await userEvent.type(input, 'a@b');
    await new Promise((r) => setTimeout(r, 200));
    expect(onSearchFiles).not.toHaveBeenCalled();
  });

  it('shows the answer with the name and directory, ignores stale answers', async () => {
    const { answer, input } = renderMentions();
    await userEvent.type(input, '@ma');
    expect(screen.queryByTestId('file-menu')).toBeNull();
    act(() => {
      answer('m');
    });
    expect(screen.queryByTestId('file-menu')).toBeNull();
    act(() => {
      answer('ma');
    });
    expect(options()).toEqual(ENTRIES);
    expect(screen.getAllByTestId('file-option')[0]).toHaveTextContent('main.ts');
    expect(screen.getAllByTestId('file-option')[0]).toHaveTextContent('src/');
  });

  it('says so when nothing matches, and Enter still sends', async () => {
    const { answer, input, onSend } = renderMentions();
    await userEvent.type(input, 'x @zzz');
    act(() => {
      answer('zzz', []);
    });
    expect(screen.getByTestId('file-empty')).toHaveTextContent('No matching files');
    await userEvent.keyboard('{Enter}');
    expect(onSend).toHaveBeenCalledWith('x @zzz', []);
  });

  it('moves with the arrows and inserts with Enter', async () => {
    const { answer, input, onSend } = renderMentions();
    await userEvent.type(input, 'see @ma');
    act(() => {
      answer('ma');
    });
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(input).toHaveValue('see @src/util/main.test.ts ');
    expect(screen.queryByTestId('file-menu')).toBeNull();
    expect(onSend).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(onSend).toHaveBeenCalledWith(
      'see @src/util/main.test.ts',
      [],
      ['src/util/main.test.ts'],
    );
  });

  it('wraps paths with spaces in quotes and sends them unquoted', async () => {
    const { answer, input, onSend } = renderMentions();
    await userEvent.type(input, '@no');
    act(() => {
      answer('no');
    });
    await userEvent.keyboard('{ArrowUp}{Tab}');
    expect(input).toHaveValue('@"my dir/notes.md" ');
    await userEvent.keyboard('{Enter}');
    expect(onSend).toHaveBeenCalledWith('@"my dir/notes.md"', [], ['my dir/notes.md']);
  });

  it('inserts on click', async () => {
    const { answer, input } = renderMentions();
    await userEvent.type(input, '@ma');
    act(() => {
      answer('ma');
    });
    await userEvent.click(screen.getByRole('option', { name: 'src/main.ts' }));
    expect(input).toHaveValue('@src/main.ts ');
  });

  it('closes on Escape and stays closed until the mention changes', async () => {
    const { answer, input } = renderMentions();
    await userEvent.type(input, '@ma');
    act(() => {
      answer('ma');
    });
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByTestId('file-menu')).toBeNull();
    await userEvent.type(input, 'i');
    act(() => {
      answer('mai');
    });
    expect(screen.queryByTestId('file-menu')).toBeNull();
    await userEvent.type(input, ' @');
    act(() => {
      answer('');
    });
    expect(screen.getByTestId('file-menu')).toBeInTheDocument();
  });

  it('only sends known, deduplicated paths', async () => {
    const { answer, input, onSend } = renderMentions();
    await userEvent.type(input, '@ma');
    act(() => {
      answer('ma');
    });
    await userEvent.keyboard('{Enter}');
    await userEvent.type(
      input,
      ' and @src/main.ts and @nope.txt and @src/util/main.test.ts{Enter}',
      {
        initialSelectionStart: 99,
        initialSelectionEnd: 99,
      },
    );
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]?.[2]).toEqual(['src/main.ts', 'src/util/main.test.ts']);
  });

  it('does not open together with the slash menu', async () => {
    const onSend = vi.fn();
    render(
      <Composer
        onSend={onSend}
        onStop={vi.fn()}
        busy={false}
        disabled={false}
        commands={COMMANDS}
        onSearchFiles={vi.fn()}
        fileResults={{ query: 're', entries: ['README.md'] }}
      />,
    );
    await userEvent.type(screen.getByLabelText('Message'), '/re');
    expect(screen.getByTestId('command-menu')).toBeInTheDocument();
    expect(screen.queryByTestId('file-menu')).toBeNull();
  });
});

describe('Composer file attachments', () => {
  const file = (name: string, content = 'hello', type = '') => new File([content], name, { type });
  const attachment = (name: string, n: number) => ({
    id: `id-${String(n)}`,
    name,
    mimeType: 'text/plain',
    size: 5,
    kind: 'text' as const,
  });

  const mount = (props: { imagesSupported?: boolean; echoes?: number; refusals?: number } = {}) => {
    const onSend = vi.fn();
    const discardUpload = vi.fn();
    let n = 0;
    const pending: {
      resolve: (a: ReturnType<typeof attachment>) => void;
      reject: (e: Error) => void;
      name: string;
    }[] = [];
    const uploadFile = vi.fn(
      (name: string) =>
        new Promise<ReturnType<typeof attachment>>((resolve, reject) => {
          pending.push({ resolve, reject, name });
        }),
    );
    const finish = (i: number) => {
      const p = pending[i];
      p?.resolve(attachment(p.name, ++n));
    };
    const view = (echoes = 0, refusals = 0) => (
      <Composer
        onSend={onSend}
        onStop={vi.fn()}
        busy={false}
        disabled={false}
        imagesSupported={props.imagesSupported ?? false}
        uploadFile={uploadFile}
        discardUpload={discardUpload}
        promptEchoes={echoes}
        promptRefusals={refusals}
        conversationShown={1}
      />
    );
    const { rerender } = render(view());
    return {
      onSend,
      uploadFile,
      discardUpload,
      pending,
      finish,
      rerender: (echoes: number, refusals: number) => {
        rerender(view(echoes, refusals));
      },
      input: screen.getByLabelText('Message'),
    };
  };
  const attach = (files: File[]) => userEvent.upload(screen.getByTestId('attach-input'), files);

  it('takes any file, uploads it, and waits for it before sending', async () => {
    const { onSend, uploadFile, finish, input } = mount();
    expect(screen.getByRole('button', { name: 'Attach files' })).toBeInTheDocument();
    expect(screen.getByTestId('attach-input')).not.toHaveAttribute('accept');
    await attach([file('notes.md', 'hello', 'text/markdown'), file('doc.pdf')]);
    await waitFor(() => {
      expect(uploadFile).toHaveBeenCalledTimes(2);
    });
    expect(uploadFile).toHaveBeenCalledWith('notes.md', 'text/markdown', 'aGVsbG8=');
    const chips = screen.getAllByTestId('file-attachment');
    expect(chips.map((c) => c.dataset.status)).toEqual(['uploading', 'uploading']);
    expect(chips[0]).toHaveTextContent('notes.md5 B');
    // Not before every file is uploaded.
    await userEvent.type(input, 'read{Enter}');
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();

    await act(async () => {
      finish(0);
      finish(1);
      await Promise.resolve();
    });
    await userEvent.keyboard('{Enter}');
    expect(onSend).toHaveBeenCalledWith('read', [], [], ['id-1', 'id-2']);
    expect(screen.queryByTestId('file-attachment')).toBeNull();
  });

  it('sends files alone, and still takes images as images when the agent accepts them', async () => {
    const { onSend, uploadFile, finish, input } = mount({ imagesSupported: true });
    await attach([file('a.png', 'hello', 'image/png'), file('a.txt')]);
    await waitFor(() => {
      expect(uploadFile).toHaveBeenCalledTimes(1);
    });
    expect(uploadFile).toHaveBeenCalledWith('a.txt', '', 'aGVsbG8=');
    expect(await screen.findAllByTestId('attachment')).toHaveLength(1);
    await act(async () => {
      finish(0);
      await Promise.resolve();
    });
    input.focus();
    await userEvent.keyboard('{Enter}');
    expect(onSend).toHaveBeenCalledWith(
      '',
      [{ mimeType: 'image/png', data: 'aGVsbG8=' }],
      [],
      ['id-1'],
    );
  });

  it('forgets a removed file, even one still uploading', async () => {
    const { discardUpload, uploadFile, finish } = mount();
    await attach([file('a.txt'), file('b.txt')]);
    await waitFor(() => {
      expect(uploadFile).toHaveBeenCalledTimes(2);
    });
    await act(async () => {
      finish(0);
      await Promise.resolve();
    });
    await userEvent.click(screen.getByRole('button', { name: 'Remove a.txt' }));
    expect(discardUpload).toHaveBeenCalledWith('id-1');
    await userEvent.click(screen.getByRole('button', { name: 'Remove b.txt' }));
    expect(screen.queryByTestId('file-attachment')).toBeNull();
    await act(async () => {
      finish(1);
      await Promise.resolve();
    });
    expect(discardUpload).toHaveBeenCalledWith('id-2');
  });

  it('says why a file was refused, and checks the size and count limits', async () => {
    const { pending, uploadFile } = mount();
    await attach([file('bad.bin')]);
    await waitFor(() => {
      expect(pending).toHaveLength(1);
    });
    await act(async () => {
      pending[0]?.reject(new Error('Disconnected'));
      await Promise.resolve();
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('bad.bin: Disconnected');
    expect(screen.queryByTestId('file-attachment')).toBeNull();

    const big = file('big.iso');
    Object.defineProperty(big, 'size', { value: 26 * 1024 * 1024 });
    await attach([big]);
    expect(await screen.findByRole('alert')).toHaveTextContent('big.iso is larger than 25 MB');
    expect(uploadFile).toHaveBeenCalledTimes(1);

    await attach(Array.from({ length: 11 }, (_, i) => file(`f${String(i)}.txt`)));
    expect(await screen.findByRole('alert')).toHaveTextContent('At most 10 files per message');
    expect(screen.getAllByTestId('file-attachment')).toHaveLength(10);
  });

  it('gives back the files of a refused message', async () => {
    const { onSend, finish, rerender, input, uploadFile } = mount();
    await attach([file('a.txt')]);
    await waitFor(() => {
      expect(uploadFile).toHaveBeenCalled();
    });
    await act(async () => {
      finish(0);
      await Promise.resolve();
    });
    await userEvent.type(input, 'go{Enter}');
    expect(onSend).toHaveBeenCalled();
    expect(screen.queryByTestId('file-attachment')).toBeNull();
    rerender(0, 1);
    expect(input).toHaveValue('go');
    expect(screen.getByTestId('file-attachment')).toHaveAttribute('data-status', 'ready');
  });
});

describe('Composer waiting for the conversation', () => {
  const view = (onSend: () => void, waitingFor: string | null) => (
    <Composer
      onSend={onSend}
      onStop={vi.fn()}
      busy={false}
      disabled={false}
      waitingFor={waitingFor}
    />
  );

  it('sends a message written meanwhile as soon as it is ready', async () => {
    const onSend = vi.fn();
    const { rerender } = render(view(onSend, 'The conversation is starting…'));
    const input = screen.getByLabelText('Message');
    await userEvent.type(input, 'hello{Enter}');
    expect(onSend).not.toHaveBeenCalled();
    expect(input).toHaveValue('hello');
    expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute('data-queued', 'true');
    rerender(view(onSend, null));
    expect(onSend).toHaveBeenCalledWith('hello', []);
    expect(input).toHaveValue('');
  });

  it('forgets the queue when the message was cleared meanwhile', async () => {
    const onSend = vi.fn();
    const { rerender } = render(view(onSend, 'Starting…'));
    const input = screen.getByLabelText('Message');
    await userEvent.type(input, 'oops{Enter}');
    await userEvent.clear(input);
    rerender(view(onSend, null));
    expect(onSend).not.toHaveBeenCalled();
    // Not sent later by surprise either.
    await userEvent.type(input, 'later');
    rerender(view(onSend, 'Starting…'));
    rerender(view(onSend, null));
    expect(onSend).not.toHaveBeenCalled();
  });

  describe('height', () => {
    afterEach(() => {
      localStorage.clear();
    });

    it('keeps the height set on its top edge, remembered, and grows from it again after sending', async () => {
      localStorage.setItem('agent-web-ui.composer-height', '200');
      const { input, onSend } = setup();
      const area = input as HTMLTextAreaElement;
      expect(area.style.height).toBe('200px');
      const handle = screen.getByRole('separator', { name: 'Resize the composer' });

      // Made smaller by hand while writing: kept, even with more text.
      handle.focus();
      fireEvent.keyDown(handle, { key: 'ArrowDown' });
      expect(area.style.height).toBe('184px');
      expect(localStorage.getItem('agent-web-ui.composer-height')).toBe('184');
      await userEvent.type(area, 'hello');
      expect(area.style.height).toBe('184px');

      // Sent: the next message starts at the remembered height.
      await userEvent.keyboard('{Enter}');
      expect(onSend).toHaveBeenCalled();
      expect(area.style.height).toBe('184px');

      // A double click goes back to the default: one line.
      fireEvent.doubleClick(handle);
      expect(localStorage.getItem('agent-web-ui.composer-height')).toBe('0');
      expect(area.style.height).toBe('27px');
    });
  });
});
