#!/usr/bin/env node
import { createServer } from 'node:http';
import { loadConfig } from './config.js';
import { createStaticHandler } from './static-files.js';

const config = loadConfig(process.argv.slice(2), process.env);
const serveStatic = createStaticHandler(config.webRoot);

const server = createServer((req, res) => {
  serveStatic(req, res).catch((error: unknown) => {
    console.error(error);
    if (!res.headersSent) {
      res.writeHead(500);
    }
    res.end();
  });
});

server.listen(config.port, config.host, () => {
  console.log(`agent-web-ui listening on http://localhost:${String(config.port)}`);
  console.log(`agent command: ${[config.agent.command, ...config.agent.args].join(' ')}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
