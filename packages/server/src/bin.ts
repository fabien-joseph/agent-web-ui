#!/usr/bin/env node
import { createApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig(process.argv.slice(2), process.env);
const app = createApp(config);

const port = await app.listen();
console.log(`agent-web-ui is running: http://localhost:${String(port)}`);
console.log(`agent: ${[config.agent.command, ...config.agent.args].join(' ')}`);
console.log(`working directory: ${config.cwd}`);

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (stopping) process.exit(1);
    stopping = true;
    void app.close().finally(() => process.exit(0));
  });
}
