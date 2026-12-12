import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Select } from './Select.tsx';
import type { SelectOption } from './Select.tsx';

const options: SelectOption[] = [
  { value: 'fast', name: 'Fast', description: 'Quick answers', cost: '0.33x' },
  { value: 'smart', name: 'Smart', cost: '3x' },
  { value: 'auto', name: 'Autopilot', disabled: true },
  { value: 'plain', name: 'Plain' },
];

const PRICED: SelectOption = {
  value: 'priced',
  name: 'Priced',
  cost: '1x',
  pricing: { input: 200, output: 1000, cacheRead: 10, cacheWrite: 1250.5 },
};

const setup = (props: { value?: string; disabled?: boolean } = {}) => {
  const onChange = vi.fn();
  render(
    <Select
      label="Model"
      testId="setting-model"
      value={props.value ?? 'fast'}
      options={options}
      disabled={props.disabled ?? false}
      onChange={onChange}
    />,
  );
  return { onChange, trigger: screen.getByTestId('setting-model') };
};

describe('Select', () => {
  it('shows the current option on a labelled trigger', () => {
    const { trigger } = setup();
    expect(trigger).toHaveTextContent('Fast');
    expect(trigger).toHaveAccessibleName('Model');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('falls back to the raw value when it is not an option', () => {
    const { trigger } = setup({ value: 'mystery' });
    expect(trigger).toHaveTextContent('mystery');
  });

  it('opens on click with exact option names, the check and cost badges', async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('option')).toHaveLength(4);
    expect(screen.getByRole('option', { name: 'Fast' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: 'Smart' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('3x')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Autopilot' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('selects with a click and reports the value', async () => {
    const { onChange, trigger } = setup();
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole('option', { name: 'Smart' }));
    expect(onChange).toHaveBeenCalledWith('smart');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('does not report an unchanged value', async () => {
    const { onChange, trigger } = setup();
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole('option', { name: 'Fast' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not select a disabled option', async () => {
    const { onChange, trigger } = setup();
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole('option', { name: 'Autopilot' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('navigates with the keyboard, skipping disabled options', async () => {
    const { onChange, trigger } = setup();
    trigger.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('listbox')).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByRole('listbox')).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', { name: 'Plain' }).id,
    );
    await userEvent.keyboard('{Home}{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('smart');
  });

  it('jumps to the End option and selects with Space', async () => {
    const { onChange, trigger } = setup();
    trigger.focus();
    await userEvent.keyboard('{Enter}{End} ');
    expect(onChange).toHaveBeenCalledWith('plain');
  });

  it('jumps to an option by typing its first letter', async () => {
    const { onChange, trigger } = setup();
    trigger.focus();
    await userEvent.keyboard('{Enter}s{Enter}');
    expect(onChange).toHaveBeenCalledWith('smart');
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    const { onChange, trigger } = setup();
    await userEvent.click(trigger);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(trigger).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes on an outside click', async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);
    await userEvent.click(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('shows the description and cost of the hovered option', async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);
    await userEvent.hover(screen.getByRole('option', { name: 'Smart' }));
    expect(screen.getByText(/Cost: 3x premium requests per prompt/)).toBeInTheDocument();
    expect(screen.getByText(/per-token prices are not exposed/)).toBeInTheDocument();
    await userEvent.hover(screen.getByRole('option', { name: 'Fast' }));
    expect(screen.getByText('Quick answers')).toBeInTheDocument();
  });

  it('shows token prices instead of the multiplier when they are known', async () => {
    render(
      <Select
        label="Model"
        testId="setting-model"
        value="fast"
        options={[...options, PRICED]}
        onChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByTestId('setting-model'));
    const priced = screen.getByRole('option', { name: 'Priced' });
    expect(priced).not.toHaveTextContent('1x');
    await userEvent.hover(priced);
    expect(screen.getByText('Cost per 1M tokens')).toBeInTheDocument();
    expect(screen.getByText('Input').nextSibling).toHaveTextContent('200 credits');
    expect(screen.getByText('Output').nextSibling).toHaveTextContent('1,000 credits');
    expect(screen.getByText('Cache write').nextSibling).toHaveTextContent('1,250.5 credits');
    expect(screen.queryByText(/premium requests/)).not.toBeInTheDocument();
  });

  it('cannot be opened when disabled', async () => {
    const { trigger } = setup({ disabled: true });
    expect(trigger).toBeDisabled();
    await userEvent.click(trigger);
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
