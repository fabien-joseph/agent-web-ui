import { describe, expect, it } from 'vitest';
import {
  fillTemplate,
  splitTemplatePrompt,
  templateTitle,
  templateVariables,
  usesNotes,
  withTemplatePrompt,
} from './templates.js';

describe('templates', () => {
  const template = {
    name: 'Bug fix',
    prompt: 'Issue {{issue}} on {{ env }}; notes in {{notes}}; again {{issue}}',
  };

  it('lists the variables to ask for, without notes', () => {
    expect(templateVariables(template)).toEqual(['issue', 'env']);
    expect(templateVariables({ ...template, title: '{{team}} — {{issue}}' })).toEqual([
      'issue',
      'env',
      'team',
    ]);
    expect(usesNotes(template)).toBe(true);
    expect(usesNotes({ prompt: 'no {{notes }' })).toBe(false);
  });

  it('fills the values in, and leaves unknown variables as written', () => {
    expect(fillTemplate(template.prompt, { issue: 'BUG-1', env: 'prod' })).toBe(
      'Issue BUG-1 on prod; notes in {{notes}}; again BUG-1',
    );
  });

  it('names a conversation from the title, else from the name and values', () => {
    expect(templateTitle({ ...template, title: 'Support — {{issue}}' }, { issue: 'BUG-1' })).toBe(
      'Support — BUG-1',
    );
    expect(templateTitle(template, { issue: 'BUG-1', env: 'prod' })).toBe('Bug fix — BUG-1 · prod');
    expect(templateTitle({ name: 'Review', prompt: 'Review it' }, {})).toBe('Review');
  });

  it('wraps the pre-prompt in front of a message, and splits it back', () => {
    const text = withTemplatePrompt('Prod "support"', 'Line 1\nLine 2', 'what I wrote');
    expect(text).toBe(
      '<conversation_template name="Prod  support ">\nLine 1\nLine 2\n</conversation_template>\n\nwhat I wrote',
    );
    expect(splitTemplatePrompt(text)).toEqual({
      name: 'Prod  support ',
      prompt: 'Line 1\nLine 2',
      text: 'what I wrote',
    });
    expect(splitTemplatePrompt('hello')).toBeNull();
    expect(splitTemplatePrompt('<conversation_template name="x">\ncut short')).toBeNull();
  });
});
