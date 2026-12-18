import type { QuestionRequest } from '@agent-web-ui/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { QuestionCard } from './QuestionCard.tsx';

const choice: QuestionRequest = {
  message: 'Which color?',
  fields: [
    {
      kind: 'choice',
      name: 'color',
      required: false,
      options: [
        { value: 'Red', label: 'Red' },
        { value: 'Blue', label: 'Blue' },
      ],
    },
  ],
};

const form: QuestionRequest = {
  message: 'Details?',
  title: 'Deployment',
  fields: [
    { kind: 'text', name: 'summary', title: 'Summary', required: true },
    { kind: 'number', name: 'priority', title: 'Priority', integer: true, required: false },
    { kind: 'boolean', name: 'urgent', title: 'Urgent', required: false },
  ],
};

describe('QuestionCard', () => {
  it('answers a single choice with one click', async () => {
    const onAnswer = vi.fn();
    render(
      <QuestionCard
        requestId="q1"
        request={choice}
        status="pending"
        answer={null}
        onAnswer={onAnswer}
      />,
    );
    expect(screen.queryByTestId('question-send')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Blue' }));
    expect(onAnswer).toHaveBeenCalledWith('q1', { action: 'accept', values: { color: 'Blue' } });
    expect(screen.getByRole('button', { name: 'Red' })).toBeDisabled();
  });

  it('checks a form before sending it, numbers parsed', async () => {
    const onAnswer = vi.fn();
    render(
      <QuestionCard
        requestId="q2"
        request={form}
        status="pending"
        answer={null}
        onAnswer={onAnswer}
      />,
    );
    expect(screen.getByText('Deployment')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('question-send'));
    expect(screen.getByTestId('question-error')).toHaveTextContent('Summary is required');
    expect(onAnswer).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText(/Summary/), 'Fix it');
    await userEvent.type(screen.getByLabelText('Priority'), '2');
    await userEvent.click(screen.getByLabelText('No'));
    await userEvent.click(screen.getByTestId('question-send'));
    expect(onAnswer).toHaveBeenCalledWith('q2', {
      action: 'accept',
      values: { summary: 'Fix it', priority: 2, urgent: false },
    });
  });

  it('skips, and shows the answer once answered', async () => {
    const onAnswer = vi.fn();
    const { rerender } = render(
      <QuestionCard
        requestId="q3"
        request={form}
        status="pending"
        answer={null}
        onAnswer={onAnswer}
      />,
    );
    await userEvent.click(screen.getByTestId('question-skip'));
    expect(onAnswer).toHaveBeenCalledWith('q3', { action: 'decline' });
    rerender(
      <QuestionCard
        requestId="q3"
        request={form}
        status="answered"
        answer={{ action: 'accept', values: { summary: 'Fix it', urgent: true } }}
        onAnswer={onAnswer}
      />,
    );
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('question-state')).toHaveTextContent('Answered');
    expect(screen.getByTestId('question-answer')).toHaveTextContent(
      'Summary: Fix it · Urgent: Yes',
    );
  });
});
