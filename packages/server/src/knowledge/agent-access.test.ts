import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { knowledgeAccess, projectsRoot } from './agent-access.js';

/** A home with a knowledge base and a projects folder `dev`. */
function setup(locations: Record<string, string> = { 'locations.yaml': 'root: ~/dev\n' }) {
  const home = mkdtempSync(path.join(tmpdir(), 'omniscient-access-'));
  const base = path.join(home, 'omniscient-knowledge');
  const dev = path.join(home, 'dev');
  mkdirSync(base);
  mkdirSync(dev);
  for (const [file, text] of Object.entries(locations)) writeFileSync(path.join(base, file), text);
  return { home, base, dev };
}

const copilot = { command: 'copilot', args: ['--acp', '--stdio'] };

describe('knowledgeAccess', () => {
  it('lets Copilot read the projects and the base, and know the base from any folder', () => {
    const { home, base, dev } = setup();
    expect(knowledgeAccess(copilot, base, {}, home)).toEqual({
      args: ['--add-dir', dev, '--add-dir', base],
      env: { COPILOT_CUSTOM_INSTRUCTIONS_DIRS: base },
      notes: [],
    });
  });

  it('adds nothing for another agent, or without a knowledge base', () => {
    const { home, base } = setup();
    expect(knowledgeAccess({ command: 'node', args: [] }, base, {}, home).args).toEqual([]);
    expect(knowledgeAccess(copilot, path.join(home, 'missing'), {}, home)).toEqual({
      args: [],
      env: {},
      notes: [],
    });
  });

  it('does not add a directory the command already adds, nor an instruction dir already set', () => {
    const { home, base } = setup();
    const agent = {
      command: '/usr/bin/copilot',
      args: ['--add-dir', '~/dev', `--add-dir=${base}`],
    };
    const access = knowledgeAccess(
      agent,
      base,
      { COPILOT_CUSTOM_INSTRUCTIONS_DIRS: `/x,${base}` },
      home,
    );
    expect(access.args).toEqual([]);
    expect(access.env.COPILOT_CUSTOM_INSTRUCTIONS_DIRS).toBe(`/x,${base}`);
    expect(
      knowledgeAccess(copilot, base, { COPILOT_CUSTOM_INSTRUCTIONS_DIRS: '/x' }, home).env,
    ).toEqual({ COPILOT_CUSTOM_INSTRUCTIONS_DIRS: `/x,${base}` });
  });

  it('says why the projects stay behind permission requests', () => {
    const { home, base } = setup({ 'locations.yaml': 'projects: {}\n' });
    expect(knowledgeAccess(copilot, base, {}, home)).toMatchObject({
      args: ['--add-dir', base],
      notes: ['no `root` in locations.yaml: the agent asks before reading the projects'],
    });
    const other = setup({ 'locations.yaml': 'root: /nowhere/dev\n' });
    expect(knowledgeAccess(copilot, other.base, {}, other.home).notes).toEqual([
      'projects root /nowhere/dev not found: the agent asks before reading the projects',
    ]);
  });
});

describe('projectsRoot', () => {
  it('prefers locations.local.yaml, and reads quotes, comments, ~ and ${HOME}', () => {
    const { home, base } = setup({
      'locations.yaml': 'root: ~/dev   # the mandated root\nprojects:\n  a:\n    root: nested\n',
    });
    expect(projectsRoot(base, home)).toBe(path.join(home, 'dev'));
    writeFileSync(path.join(base, 'locations.local.yaml'), 'root: "${HOME}/work"\n');
    expect(projectsRoot(base, home)).toBe(path.join(home, 'work'));
    writeFileSync(path.join(base, 'locations.local.yaml'), '# root: /commented/out\n');
    expect(projectsRoot(base, home)).toBe(path.join(home, 'dev'));
  });
});
