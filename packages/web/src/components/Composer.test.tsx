import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Composer } from './Composer.tsx';

const setup = (props: { busy?: boolean; disabled?: boolean; imagesSupported?: boolean } = {}) => {
  const onSend = vi.fn();
  const onStop = vi.fn();
  render(
    <Composer
      onSend={onSend}
      onStop={onStop}
      busy={props.busy ?? false}
      disabled={props.disabled ?? false}
      imagesSupported={props.imagesSupported ?? false}
    />,
  );
  return { onSend, onStop, input: screen.getByLabelText('Message') };
};

describe('Composer', () => {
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
    expect(screen.getByTestId('usage')).toHaveTextContent('12% · 15k/128k');
  });

  it('is disabled when disabled', () => {
    const { input } = setup({ disabled: true });
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('shows Stop while busy', async () => {
    const { onStop, input } = setup({ busy: true });
    expect(input).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(onStop).toHaveBeenCalledOnce();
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
