import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  CONVERSATION_PARAM,
  PROTOCOL_VERSION,
  WS_PATH,
  type ServerMessage,
} from '@agent-web-ui/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import { AgentManager } from './agent-manager.js';
import type { Config } from './config.js';
import { Conversation, type ConversationView } from './conversation.js';
import {
  fetchCopilotPrices,
  isCopilotCommand,
  withPrices,
  type ModelPrices,
} from './model-prices/index.js';
import { createStaticHandler } from './static-files.js';
import { MAX_CLIENT_MESSAGE_BYTES, parseClientMessage } from './ws/client-message.js';
import { isAllowedHost, isAllowedOrigin } from './ws/request-guard.js';

/** Conversations kept in memory; beyond it, the oldest one no tab shows is ended. */
const MAX_CONVERSATIONS = 20;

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
  /**
   * Loads the model token prices, once, when the server starts listening.
   * Default: read from the Copilot CLI catalog when the agent is Copilot.
   */
  loadModelPrices?: (() => Promise<ModelPrices>) | null;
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
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_CLIENT_MESSAGE_BYTES });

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
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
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
      void handleConnection(ws, url.searchParams.get(CONVERSATION_PARAM));
    });
  });

  const conversations = new Map<string, Conversation>();
  let modelPrices: ModelPrices = new Map();
  const loadModelPrices =
    options.loadModelPrices !== undefined
      ? options.loadModelPrices
      : isCopilotCommand(config.agent.command)
        ? () =>
            fetchCopilotPrices({
              command: config.agent.command,
              cwd: config.cwd,
              ...(options.debug
                ? {
                    debug: (line: string) => {
                      log(`[prices] ${line}`);
                    },
                  }
                : {}),
            })
        : null;
  const decorateSettings = (settings: Parameters<typeof withPrices>[0]) =>
    withPrices(settings, modelPrices);

  /** Starts a new agent session; the agent process is started if needed. */
  async function startConversation(): Promise<Conversation> {
    const agent = await agents.get();
    const conversation = new Conversation(decorateSettings);
    const session = await agent.newSession(config.cwd, conversation.handlers);
    conversation.start(session, {
      protocolVersion: PROTOCOL_VERSION,
      sessionId: session.id,
      agent: agent.info,
      cwd: config.cwd,
      settings: session.settings,
      capabilities: agent.capabilities,
    });
    evictDetachedConversations();
    conversations.set(conversation.id, conversation);
    void agent.exited.then(({ code, signal }) => {
      conversations.delete(conversation.id);
      conversation.end(
        `The agent exited (code ${String(code)}, signal ${String(signal)}). Reload the page to restart it.`,
      );
    });
    return conversation;
  }

  function endConversation(conversation: Conversation): void {
    conversations.delete(conversation.id);
    conversation.end();
  }

  function evictDetachedConversations(): void {
    const detached = [...conversations.values()]
      .filter((conversation) => !conversation.attached)
      .sort((a, b) => a.lastSeen - b.lastSeen);
    while (conversations.size >= MAX_CONVERSATIONS && detached.length > 0) {
      const oldest = detached.shift();
      if (oldest) endConversation(oldest);
    }
  }

  async function handleConnection(ws: WebSocket, requestedId: string | null): Promise<void> {
    const send = (message: ServerMessage) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
    };
    const view: ConversationView = {
      send,
      close: (reason) => {
        send({ type: 'fatal_error', message: reason });
        ws.close();
      },
    };
    let conversation: Conversation | null = null;
    let switching = false;
    let closed = false;

    const show = async (start: () => Promise<Conversation>) => {
      switching = true;
      try {
        const next = await start();
        conversation = next;
        if (closed) {
          next.detach(view);
        } else {
          next.attach(view);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        log(`agent start failed: ${message}`);
        view.close(message);
      } finally {
        switching = false;
      }
    };

    ws.on('close', () => {
      closed = true;
      // The conversation goes on without the tab, ready to be resumed.
      conversation?.detach(view);
    });
    ws.on('message', (data, isBinary) => {
      const message = isBinary ? null : parseClientMessage(rawDataToString(data));
      if (!message) {
        send({ type: 'turn_error', message: 'Invalid message' });
      } else if (!conversation || switching) {
        send({ type: 'turn_error', message: 'The session is not ready yet' });
      } else if (message.type === 'new_conversation') {
        endConversation(conversation);
        conversation = null;
        void show(startConversation);
      } else {
        conversation.handle(message);
      }
    });

    const existing = requestedId === null ? undefined : conversations.get(requestedId);
    await show(() => Promise.resolve(existing ?? startConversation()));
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
          loadModelPrices?.()
            .then((prices) => {
              modelPrices = prices;
              if (prices.size > 0) {
                for (const conversation of conversations.values()) conversation.refreshSettings();
              }
            })
            .catch(() => undefined);
        });
      }),
    close: async () => {
      for (const conversation of conversations.values()) conversation.end();
      conversations.clear();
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
