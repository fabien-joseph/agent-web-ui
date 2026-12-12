import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Composer } from './Composer.tsx';

const setup = (props: { busy?: boolean; disabled?: boolean } = {}) => {
  const onSend = vi.fn();
  const onStop = vi.fn();
  render(
    <Composer
      onSend={onSend}
      onStop={onStop}
      busy={props.busy ?? false}
      disabled={props.disabled ?? false}
    />,
  );
  return { onSend, onStop, input: screen.getByLabelText('Message') };
};

describe('Composer', () => {
  it('sends on Enter and clears the input', async () => {
    const { onSend, input } = setup();
    await userEvent.type(input, 'hello{Enter}');
    expect(onSend).toHaveBeenCalledWith('hello');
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
    expect(onSend).toHaveBeenCalledWith('yo');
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
