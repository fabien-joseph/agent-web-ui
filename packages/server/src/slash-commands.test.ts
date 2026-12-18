import { describe, expect, it } from 'vitest';
import { isClearCommand, offeredCommands, refusedCommand } from './slash-commands.js';

describe('refusedCommand', () => {
  it.each([
    '/allow-all',
    '/allow-all on',
    '  /AUTOPILOT fix the build',
    '/yolo',
    '/permissions allow-all',
    '/permissions assisted',
  ])('refuses %j', (text) => {
    expect(refusedCommand(text)).toMatch(
      /is disabled here: it would let the agent act without asking/,
    );
  });

  it.each([
    '/permissions',
    '/permissions show',
    '/permissions default',
    '/usage',
    '/review now',
    'allow-all please',
    'hello /autopilot',
  ])('allows %j', (text) => {
    expect(refusedCommand(text)).toBeNull();
  });
});

describe('offeredCommands', () => {
  it('leaves out the unsafe and replaced commands', () => {
    const names = ['usage', 'allow-all', 'autopilot', 'permissions', 'model', 'review'].map(
      (name) => ({ name, description: name }),
    );
    expect(offeredCommands(names).map((c) => c.name)).toEqual(['clear', 'usage', 'review']);
  });
});

describe('isClearCommand', () => {
  it('knows /clear alone, in any case, and nothing else', () => {
    expect(isClearCommand('/clear')).toBe(true);
    expect(isClearCommand('  /CLEAR  ')).toBe(true);
    expect(isClearCommand('/clear everything')).toBe(false);
    expect(isClearCommand('clear')).toBe(false);
    expect(isClearCommand('/clean')).toBe(false);
  });
});
