import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PROTOCOL_VERSION, WS_PATH, type ServerMessage } from '@agent-web-ui/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import { AgentManager } from './agent-manager.js';
import { ChatSession } from './chat-session.js';
import type { Config } from './config.js';
import { createStaticHandler } from './static-files.js';
import { parseClientMessage } from './ws/client-message.js';
import { isAllowedHost, isAllowedOrigin } from './ws/request-guard.js';

const MAX_MESSAGE_BYTES = 1024 * 1024;

export interface App {
  server: Server;
  agents: AgentManager;
  /** Starts listening; resolves with the actual port. */
  listen(): Promise<number>;
  close(): Promise<void>;
}

export interface AppOptions {
  log?: (line: string) => void;
  /** Logs a summary of every ACP message. */
  debug?: boolean;
}

export function createApp(config: Config, options: AppOptions = {}): App {
  const log =
    options.log ??
    ((line: string) => {
      console.error(line);
    });
  const agents = new AgentManager({
    command: config.agent.command,
    args: config.agent.args,
    cwd: config.cwd,
    ...(options.debug
      ? {
          onDebug: (line: string) => {
            log(`[acp] ${line}`);
          },
        }
      : {}),
    onLog: (line) => {
      log(`[agent] ${line}`);
    },
  });
  const serveStatic = createStaticHandler(config.webRoot);
  const server = createServer();
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });

  const port = () => (server.address() as AddressInfo).port;

  server.on('request', (req, res) => {
    if (!isAllowedHost(req.headers.host, port())) {
      res.writeHead(403, { 'content-type': 'text/plain' }).end('Forbidden host');
      return;
    }
    serveStatic(req, res).catch((error: unknown) => {
      log(`static file error: ${String(error)}`);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  server.on('upgrade', (req, socket, head) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (
      path !== WS_PATH ||
      !isAllowedHost(req.headers.host, port()) ||
      !isAllowedOrigin(req.headers.origin, port(), config.extraOrigins)
    ) {
      log(`rejected WebSocket upgrade (path ${path}, origin ${String(req.headers.origin)})`);
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      void handleConnection(ws);
    });
  });

  async function handleConnection(ws: WebSocket): Promise<void> {
    const send = (message: ServerMessage) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
    };
    const chat = new ChatSession(send);
    ws.on('close', () => {
      chat.close();
    });
    ws.on('message', (data, isBinary) => {
      const message = isBinary ? null : parseClientMessage(rawDataToString(data));
      if (message) {
        chat.handle(message);
      } else {
        send({ type: 'turn_error', message: 'Invalid message' });
      }
    });

    try {
      const agent = await agents.get();
      const session = await agent.newSession(config.cwd, chat.handlers);
      chat.attach(session);
      void agent.exited.then(({ code, signal }) => {
        send({
          type: 'fatal_error',
          message: `The agent exited (code ${String(code)}, signal ${String(signal)}). Reload the page to restart it.`,
        });
        ws.close();
      });
      send({
        type: 'session_ready',
        protocolVersion: PROTOCOL_VERSION,
        sessionId: session.id,
        agent: agent.info,
        cwd: config.cwd,
        settings: session.settings,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log(`agent start failed: ${message}`);
      send({ type: 'fatal_error', message });
      ws.close();
    }
  }

  return {
    server,
    agents,
    listen: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.port, config.host, () => {
          server.off('error', reject);
          resolve(port());
        });
      }),
    close: async () => {
      for (const client of wss.clients) client.terminate();
      wss.close();
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      });
      await agents.stop();
    },
  };
}

function rawDataToString(data: WebSocket.RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  return data.toString('utf8');
}
