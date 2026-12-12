import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_HISTORY, PromptHistory } from './promptHistory.ts';

beforeEach(() => {
  localStorage.clear();
});

describe('PromptHistory', () => {
  it('walks back and forth, then returns the draft', () => {
    const h = new PromptHistory();
    h.add('one');
    h.add('two');
    expect(h.previous('my draft')).toBe('two');
    expect(h.previous('two')).toBe('one');
    expect(h.previous('one')).toBeNull();
    expect(h.next()).toBe('two');
    expect(h.next()).toBe('my draft');
    expect(h.next()).toBeNull();
  });

  it('is empty at first, and ignores blank messages', () => {
    const h = new PromptHistory();
    expect(h.previous('')).toBeNull();
    h.add('   ');
    expect(h.previous('')).toBeNull();
  });

  it('moves a repeated message to the end and keeps the newest entries', () => {
    const h = new PromptHistory();
    h.add('a');
    h.add('b');
    h.add('a');
    expect(h.previous('')).toBe('a');
    expect(h.previous('')).toBe('b');
    expect(h.previous('')).toBeNull();

    for (let i = 0; i < MAX_HISTORY + 10; i++) h.add(`m${String(i)}`);
    let count = 0;
    while (h.previous('') !== null) count++;
    expect(count).toBe(MAX_HISTORY);
  });

  it('starts again from the newest entry after an edit or a send', () => {
    const h = new PromptHistory();
    h.add('one');
    h.add('two');
    h.previous('');
    h.previous('');
    h.edited();
    expect(h.previous('one!')).toBe('two');
    h.add('three');
    expect(h.previous('')).toBe('three');
  });

  it('survives a reload through localStorage, and tolerates bad data', () => {
    new PromptHistory().add('kept');
    expect(new PromptHistory().previous('')).toBe('kept');
    localStorage.setItem('agent-web-ui.history', '{not json');
    expect(new PromptHistory().previous('')).toBeNull();
    localStorage.setItem('agent-web-ui.history', '[1, "ok", null]');
    expect(new PromptHistory().previous('')).toBe('ok');
  });
});
