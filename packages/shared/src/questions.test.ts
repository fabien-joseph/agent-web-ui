import { describe, expect, it } from 'vitest';
import { answerError, describeAnswer, quickChoices, type QuestionRequest } from './questions.js';

const form: QuestionRequest = {
  message: 'Details?',
  fields: [
    { kind: 'text', name: 'summary', title: 'Summary', required: true, maxLength: 10 },
    { kind: 'number', name: 'priority', integer: true, minimum: 1, maximum: 5, required: false },
    { kind: 'boolean', name: 'urgent', required: false },
    {
      kind: 'choice',
      name: 'target',
      required: false,
      options: [
        { value: 'eu', label: 'Europe' },
        { value: 'us', label: 'United States' },
      ],
    },
    {
      kind: 'multi',
      name: 'envs',
      required: false,
      maxItems: 2,
      options: ['dev', 'staging', 'prod'].map((v) => ({ value: v, label: v })),
    },
  ],
};

describe('questions', () => {
  it('checks an answer against the fields', () => {
    expect(answerError(form, {})).toBe('Summary is required');
    expect(answerError(form, { summary: 'way too long here' })).toBe(
      'Summary takes at most 10 characters',
    );
    expect(answerError(form, { summary: 'ok', priority: 2.5 })).toBe(
      'priority must be a whole number',
    );
    expect(answerError(form, { summary: 'ok', priority: 7 })).toBe('priority must be at most 5');
    expect(answerError(form, { summary: 'ok', urgent: 'yes' })).toBe('urgent must be yes or no');
    // A free answer ("Other") is the user's own: accepted.
    expect(answerError(form, { summary: 'ok', target: 'Asia, maybe' })).toBeNull();
    expect(answerError(form, { summary: 'ok', target: 3 })).toBe(
      'target: choose one of the options',
    );
    expect(answerError(form, { summary: 'ok', envs: ['dev', 'qa'] })).toBeNull();
    expect(answerError(form, { summary: 'ok', envs: ['dev', ' '] })).toBe(
      'envs: choose among the options',
    );
    expect(answerError(form, { summary: 'ok', envs: ['dev', 'staging', 'prod'] })).toBe(
      'envs: choose at most 2',
    );
    expect(answerError(form, { summary: 'ok', other: 1 })).toBe('Unknown field: other');
    expect(
      answerError(form, { summary: 'ok', priority: 3, urgent: true, target: 'eu', envs: ['dev'] }),
    ).toBeNull();
  });

  it('offers one-click answers for a single choice or yes/no field only', () => {
    expect(quickChoices(form)).toBeNull();
    const target = form.fields.find((f) => f.name === 'target');
    if (!target) throw new Error('no target field');
    const choice = { message: 'Color?', fields: [target] };
    expect(quickChoices(choice)).toEqual({
      field: 'target',
      options: [
        { label: 'Europe', value: 'eu' },
        { label: 'United States', value: 'us' },
      ],
      other: true,
    });
    expect(
      quickChoices({ message: 'Go?', fields: [{ kind: 'boolean', name: 'go', required: true }] })
        ?.options,
    ).toEqual([
      { label: 'Yes', value: true },
      { label: 'No', value: false },
    ]);
  });

  it('describes an answer in one line', () => {
    expect(
      describeAnswer(form, {
        action: 'accept',
        values: { summary: 'ok', urgent: false, target: 'us', envs: ['dev', 'prod'] },
      }),
    ).toBe('Summary: ok · urgent: No · target: United States · envs: dev, prod');
    expect(describeAnswer(form, { action: 'decline' })).toBe('Skipped');
  });
});
