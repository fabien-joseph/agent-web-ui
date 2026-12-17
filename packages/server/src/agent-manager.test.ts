import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentManager } from './agent-manager.js';

const MOCK_AGENT = fileURLToPath(new URL('../../mock-agent/dist/bin.js', import.meta.url));
const managers: AgentManager[] = [];

afterEach(async () => {
  await Promise.all(managers.splice(0).map((m) => m.stop()));
});

function manager() {
  const m = new AgentManager({
    command: process.execPath,
    args: [MOCK_AGENT],
    cwd: process.cwd(),
    env: {
      ...process.env,
      MOCK_AGENT_SESSIONS_DIR: mkdtempSync(path.join(tmpdir(), 'mock-sessions-')),
    },
  });
  managers.push(m);
  return m;
}

describe('AgentManager', () => {
  it('starts one process per call, and counts those running', async () => {
    const m = manager();
    const a = await m.start();
    const b = await m.start();
    expect(a).not.toBe(b);
    expect(m.count).toBe(2);
    await a.stop();
    expect(m.count).toBe(1);
  });

  it('lends a running process, or starts one and stops it after', async () => {
    const m = manager();
    const lent = await m.start();
    await expect(m.withAgent((agent) => Promise.resolve(agent))).resolves.toBe(lent);
    await lent.stop();
    const temporary = await m.withAgent((agent) => Promise.resolve(agent));
    expect(temporary).not.toBe(lent);
    await temporary.exited;
    expect(m.count).toBe(0);
  });

  it('never lends a process that is stopping', async () => {
    const m = manager();
    const stopping = await m.start();
    void stopping.stop();
    const used = await m.withAgent(async (agent) => {
      await agent.listSessions();
      return agent;
    });
    expect(used).not.toBe(stopping);
  });
});
