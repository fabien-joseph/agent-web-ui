import type { ConversationTemplate } from '@agent-web-ui/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { TemplateList } from '../chat/state.ts';
import { NewConversationDialog } from './NewConversationDialog.tsx';

const template: ConversationTemplate = {
  id: 't1',
  name: 'Bug fix',
  title: 'Bug fix — {{issue}}',
  cwd: '~/work',
  prompt: 'Issue {{issue}}. Notes: {{notes}}',
};

function setup(
  templates: TemplateList | null = { items: [template], error: null, saved: null, n: 1 },
) {
  const props = {
    templates,
    error: null,
    onListTemplates: vi.fn(),
    onSaveTemplate: vi.fn(),
    onDeleteTemplate: vi.fn(),
    onStart: vi.fn(),
    onPickFolder: vi.fn(),
    onCancel: vi.fn(),
  };
  const view = render(<NewConversationDialog {...props} />);
  return { props, view };
}

describe('NewConversationDialog', () => {
  it('asks for the templates, and leads to the folder picker', async () => {
    const { props } = setup();
    expect(props.onListTemplates).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByTestId('new-choice-folder'));
    expect(props.onPickFolder).toHaveBeenCalledOnce();
  });

  it('asks for the variables, then starts from the template', async () => {
    const { props } = setup();
    await userEvent.click(screen.getByTestId('new-choice-template'));
    await userEvent.click(screen.getByTestId('template-open'));
    const start = screen.getByTestId('template-start-button');
    expect(start).toBeDisabled();
    await userEvent.type(screen.getByTestId('template-value'), 'BUG-7');
    expect(screen.getByTestId('template-title-preview')).toHaveTextContent('Bug fix — BUG-7');
    await userEvent.click(start);
    expect(props.onStart).toHaveBeenCalledWith('t1', { issue: 'BUG-7' });
  });

  it('saves a new template and goes back to the list once saved', async () => {
    const { props, view } = setup({ items: [], error: null, saved: null, n: 1 });
    await userEvent.click(screen.getByTestId('new-choice-create'));
    const save = screen.getByTestId('template-save');
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByTestId('template-name'), 'Review');
    await userEvent.click(screen.getByTestId('template-prompt'));
    await userEvent.paste('Review {{branch}}');
    expect(screen.getByTestId('template-variables')).toHaveTextContent('branch');
    await userEvent.click(save);
    expect(props.onSaveTemplate).toHaveBeenCalledWith({
      name: 'Review',
      prompt: 'Review {{branch}}',
      cwd: '',
      title: '',
    });

    // Refused: the error shows and the form stays.
    view.rerender(
      <NewConversationDialog
        {...props}
        templates={{ items: [], error: 'Disk full', saved: null, n: 2 }}
      />,
    );
    expect(screen.getByTestId('template-error')).toHaveTextContent('Disk full');
    await userEvent.click(save);
    view.rerender(
      <NewConversationDialog
        {...props}
        templates={{
          items: [{ ...template, id: 't2', name: 'Review' }],
          error: null,
          saved: 't2',
          n: 3,
        }}
      />,
    );
    expect(screen.getByTestId('template-item')).toHaveTextContent('Review');
  });

  it('deletes a template once confirmed', async () => {
    const { props } = setup();
    await userEvent.click(screen.getByTestId('new-choice-template'));
    await userEvent.click(screen.getByRole('button', { name: 'Delete Bug fix' }));
    await userEvent.click(screen.getByTestId('template-delete-confirm'));
    expect(props.onDeleteTemplate).toHaveBeenCalledWith('t1');
  });

  it('closes on Escape', async () => {
    const { props } = setup();
    await userEvent.keyboard('{Escape}');
    expect(props.onCancel).toHaveBeenCalled();
  });
});
