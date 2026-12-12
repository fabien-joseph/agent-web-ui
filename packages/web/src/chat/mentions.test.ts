import { describe, expect, it } from 'vitest';
import type { MentionQuery } from './mentions.ts';
import {
  collectFiles,
  findMention,
  formatMention,
  insertMention,
  parseMentions,
} from './mentions.ts';

const mentionAt = (text: string, caret: number): MentionQuery => {
  const mention = findMention(text, caret);
  if (!mention) throw new Error('no mention');
  return mention;
};

describe('findMention', () => {
  it('finds a mention at the start of the text', () => {
    expect(findMention('@src/ma', 7)).toEqual({ start: 0, query: 'src/ma', quoted: false });
  });
  it('finds a mention after whitespace', () => {
    expect(findMention('look at @src/ma', 15)).toEqual({
      start: 8,
      query: 'src/ma',
      quoted: false,
    });
    expect(findMention('a\n@x', 4)).toMatchObject({ start: 2, query: 'x' });
  });
  it('opens on a bare @', () => {
    expect(findMention('hi @', 4)).toEqual({ start: 3, query: '', quoted: false });
  });
  it('ignores an @ inside a word', () => {
    expect(findMention('a@b', 3)).toBeNull();
    expect(findMention('mail me@x.io', 12)).toBeNull();
  });
  it('only looks at the text before the caret', () => {
    expect(findMention('see @src/main now', 8)).toMatchObject({ query: 'src' });
    expect(findMention('see @src/main now', 3)).toBeNull();
    expect(findMention('see @src/main now', 4)).toBeNull();
    expect(findMention('see @src/main now', 5)).toMatchObject({ query: '' });
  });
  it('closes after a space', () => {
    expect(findMention('@a b', 4)).toBeNull();
  });
  it('supports the quoted form', () => {
    expect(findMention('x @"my dir/fi', 13)).toEqual({
      start: 2,
      query: 'my dir/fi',
      quoted: true,
    });
    expect(findMention('x @"my dir/fi"', 14)).toBeNull();
  });
});

describe('formatMention / insertMention', () => {
  it('quotes paths with spaces', () => {
    expect(formatMention('src/a.ts')).toBe('@src/a.ts');
    expect(formatMention('my dir/a.ts')).toBe('@"my dir/a.ts"');
  });
  it('replaces the query and adds a space', () => {
    const text = 'explain @agent.t';
    const mention = mentionAt(text, text.length);
    expect(insertMention(text, mention, text.length, 'src/agent.ts')).toEqual({
      text: 'explain @src/agent.ts ',
      caret: 22,
    });
  });
  it('replaces a quoted query and keeps the rest', () => {
    const text = 'a @"my d b';
    const mention = mentionAt(text, 8);
    const next = insertMention(text, mention, 8, 'my dir/x.ts');
    expect(next.text).toBe('a @"my dir/x.ts" b');
  });
});

describe('parseMentions / collectFiles', () => {
  it('parses plain and quoted tokens with positions', () => {
    const text = 'a @x.ts and @"my f/y.ts" b@no';
    const tokens = parseMentions(text);
    expect(tokens.map((t) => t.path)).toEqual(['x.ts', 'my f/y.ts']);
    expect(tokens.map((t) => text.slice(t.start, t.end))[0]).toBe('@x.ts');
    expect(tokens.map((t) => text.slice(t.start, t.end))[1]).toBe('@"my f/y.ts"');
  });
  it('leaves trailing punctuation out of plain paths', () => {
    const text = 'see @src/a.ts, then (with @b.ts). Also @"c d.ts".';
    const tokens = parseMentions(text);
    expect(tokens.map((t) => t.path)).toEqual(['src/a.ts', 'b.ts', 'c d.ts']);
    expect(tokens.map((t) => text.slice(t.start, t.end))).toEqual([
      '@src/a.ts',
      '@b.ts',
      '@"c d.ts"',
    ]);
    expect(collectFiles(text, new Set(['src/a.ts', 'b.ts']), 20)).toEqual(['src/a.ts', 'b.ts']);
  });
  it('round-trips paths with quotes and backslashes', () => {
    const path = 'docs/say "hi" \\ there.md';
    const text = `read ${formatMention(path)} now`;
    expect(parseMentions(text).map((t) => t.path)).toEqual([path]);
    expect(collectFiles(text, new Set([path]), 20)).toEqual([path]);
  });
  it('keeps only known paths, deduped, capped', () => {
    const known = new Set(['a.ts', 'b.ts', 'c.ts']);
    expect(collectFiles('@a.ts @unknown @b.ts @a.ts', known, 20)).toEqual(['a.ts', 'b.ts']);
    expect(collectFiles('@a.ts @b.ts @c.ts', known, 2)).toEqual(['a.ts', 'b.ts']);
  });
});
