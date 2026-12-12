import type { SessionSetting } from '@agent-web-ui/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SettingsBar, SettingsNotices } from './SettingsBar.tsx';

const settings: SessionSetting[] = [
  {
    id: 'model',
    name: 'Model',
    category: 'model',
    currentValue: 'fast',
    options: [
      { value: 'fast', name: 'Fast', description: 'Quick answers' },
      { value: 'smart', name: 'Smart' },
    ],
  },
  {
    id: 'mode',
    name: 'Mode',
    category: 'mode',
    currentValue: 'agent',
    options: [
      { value: 'agent', name: 'Agent' },
      { value: 'plan', name: 'Plan' },
    ],
  },
];

const setup = (
  props: Partial<Parameters<typeof SettingsBar>[0]> & { error?: string | null } = {},
) => {
  const onChange = vi.fn();
  render(
    <>
      <SettingsBar settings={settings} disabled={false} onChange={onChange} {...props} />
      <SettingsNotices settings={props.settings ?? settings} error={props.error ?? null} />
    </>,
  );
  return { onChange };
};

describe('SettingsBar', () => {
  it('renders nothing without settings', () => {
    const { container } = render(<SettingsBar settings={[]} disabled={false} onChange={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders a labelled dropdown per setting with its options', async () => {
    setup();
    const model = screen.getByLabelText('Model');
    expect(model).toHaveTextContent('Fast');
    expect(screen.getByTestId('setting-mode')).toHaveTextContent('Agent');
    await userEvent.click(screen.getByTestId('setting-mode'));
    expect(screen.getByRole('option', { name: 'Plan' })).toBeInTheDocument();
  });

  it('reports a change with the setting id and value', async () => {
    const { onChange } = setup();
    await userEvent.click(screen.getByTestId('setting-model'));
    await userEvent.click(screen.getByRole('option', { name: 'Smart' }));
    expect(onChange).toHaveBeenCalledWith('model', 'smart');
  });

  it('disables the dropdowns', () => {
    setup({ disabled: true });
    expect(screen.getByTestId('setting-model')).toBeDisabled();
    expect(screen.getByTestId('setting-mode')).toBeDisabled();
  });

  it('warns when the current option is unsafe', () => {
    const unsafe: SessionSetting[] = [
      {
        id: 'mode',
        name: 'Mode',
        category: 'mode',
        currentValue: 'auto',
        options: [
          { value: 'agent', name: 'Agent' },
          { value: 'auto', name: 'Autopilot', unsafe: true },
        ],
      },
    ];
    setup({ settings: unsafe });
    expect(screen.getByTestId('setting-mode')).toHaveTextContent('Autopilot');
    expect(screen.getByRole('alert')).toHaveTextContent(
      '⚠ Autopilot: the agent may act without asking',
    );
  });

  it('shows no warning for safe values and shows the error', () => {
    setup({ error: 'Not allowed' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('setting-error')).toHaveTextContent('Not allowed');
  });
});
