import { startAgent, type AgentLaunchOptions, type AgentProcess } from './acp/index.js';

/**
 * Starts agent processes: one for each conversation, so that an agent that
 * crashes or hangs only takes its own conversation down. Listing past
 * sessions borrows any running process, or starts one just for that.
 */
export class AgentManager {
  private readonly running = new Set<AgentProcess>();
  /** Asked to stop, not exited yet: never lent out. */
  private readonly stopping = new WeakSet<AgentProcess>();

  constructor(private readonly options: AgentLaunchOptions) {}

  /** Starts a new agent process; the caller stops it (or `stop` does). */
  async start(): Promise<AgentProcess> {
    const agent = await startAgent(this.options);
    const stop = agent.stop.bind(agent);
    agent.stop = () => {
      this.stopping.add(agent);
      return stop();
    };
    this.running.add(agent);
    void agent.exited.then(() => {
      this.running.delete(agent);
    });
    return agent;
  }

  /** Agent processes running now. */
  get count(): number {
    return this.running.size;
  }

  /**
   * Runs `use` with a running agent, or with one started for it and stopped
   * right after (e.g. to list past sessions while every conversation sleeps).
   */
  async withAgent<T>(use: (agent: AgentProcess) => Promise<T>): Promise<T> {
    const running = [...this.running].find((agent) => !this.stopping.has(agent));
    if (running) return use(running);
    const agent = await this.start();
    try {
      return await use(agent);
    } finally {
      void agent.stop();
    }
  }

  /** Stops every agent process. */
  async stop(): Promise<void> {
    await Promise.all([...this.running].map((agent) => agent.stop().catch(() => undefined)));
  }
}
