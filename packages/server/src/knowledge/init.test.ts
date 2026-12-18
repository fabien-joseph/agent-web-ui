import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { initKnowledgeBase, InitError } from './init.js';

/** A git identity for the first commit, whatever the machine running the tests. */
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

function home(): string {
  return mkdtempSync(path.join(tmpdir(), 'omniscient-init-'));
}

describe('initKnowledgeBase', () => {
  it('copies the kit, names its .gitignore, and makes a first commit on main', () => {
    const h = home();
    mkdirSync(path.join(h, 'dev'));
    const dir = path.join(h, 'omniscient-knowledge');
    const lines = initKnowledgeBase(dir, { env, home: h });

    expect(readFileSync(path.join(dir, 'AGENTS.md'), 'utf8')).toContain('kb-index:start');
    expect(existsSync(path.join(dir, '.github/skills/kb-explore/SKILL.md'))).toBe(true);
    expect(readFileSync(path.join(dir, '.gitignore'), 'utf8')).toContain('locations.local.yaml');
    expect(existsSync(path.join(dir, 'gitignore'))).toBe(false);

    const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
    expect(git('branch', '--show-current').trim()).toBe('main');
    expect(git('log', '--format=%s')).toBe('Knowledge base from the Omniscient kit\n');
    expect(git('status', '--short')).toBe('');
    expect(lines[0]).toBe(`Knowledge base created in ${dir}`);
    expect(lines).toContain(
      `- Projects are read from ${path.join(h, 'dev')} (root in locations.yaml).`,
    );
  });

  it('accepts an empty folder, and says when the projects root is missing', () => {
    const h = home();
    const dir = path.join(h, 'kb');
    mkdirSync(dir);
    const lines = initKnowledgeBase(dir, { env, home: h });
    expect(existsSync(path.join(dir, 'AGENTS.md'))).toBe(true);
    expect(lines.join('\n')).toContain(`${path.join(h, 'dev')} does not exist`);
  });

  it('never touches a folder that already has files', () => {
    const dir = path.join(home(), 'kb');
    mkdirSync(dir);
    writeFileSync(path.join(dir, 'AGENTS.md'), 'mine');
    expect(() => initKnowledgeBase(dir, { env, home: home() })).toThrow(InitError);
    expect(readFileSync(path.join(dir, 'AGENTS.md'), 'utf8')).toBe('mine');
  });

  it('leaves the files and says what to run when git fails', () => {
    const h = home();
    const dir = path.join(h, 'kb');
    const lines = initKnowledgeBase(dir, { env: { ...env, PATH: '/nonexistent' }, home: h });
    expect(existsSync(path.join(dir, 'AGENTS.md'))).toBe(true);
    expect(lines.join('\n')).toContain('Git step failed');
    expect(lines.join('\n')).toContain('git init -b main');
  });
});
