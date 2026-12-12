import { startAgent, type AgentLaunchOptions, type AgentProcess } from './acp/index.js';

/**
 * Owns the single agent process shared by all browser connections.
 * Started on first use; restarted on next use after it exits.
 */
export class AgentManager {
  private current: Promise<AgentProcess> | null = null;

  constructor(private readonly options: AgentLaunchOptions) {}

  get(): Promise<AgentProcess> {
    if (!this.current) {
      const starting = startAgent(this.options);
      this.current = starting;
      starting.then(
        (agent) => {
          void agent.exited.then(() => {
            if (this.current === starting) this.current = null;
          });
        },
        () => {
          if (this.current === starting) this.current = null;
        },
      );
    }
    return this.current;
  }

  async stop(): Promise<void> {
    const current = this.current;
    this.current = null;
    if (current) {
      await current.then((agent) => agent.stop()).catch(() => undefined);
    }
  }
}
