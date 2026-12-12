import { describe, expect, it } from 'vitest';
import { offeredCommands, refusedCommand } from './slash-commands.js';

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
    expect(offeredCommands(names).map((c) => c.name)).toEqual(['usage', 'review']);
  });
});
