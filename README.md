# agent-web-ui

A local web chat UI for coding agents that speak the
[Agent Client Protocol (ACP)](https://agentclientprotocol.com), starting with
[GitHub Copilot CLI](https://docs.github.com/en/copilot/reference/copilot-cli-reference/acp-server).

> **Status: early work in progress.** Chat streaming and action approval work against the bundled
> mock agent; not yet tested with a real agent.

## How it works

```
Browser  ──WebSocket──▶  agent-web-ui server  ──stdio (ACP)──▶  copilot --acp --stdio
         127.0.0.1 only                         child process
```

- The server starts the agent as a child process over stdio: the agent opens no network port.
- The server listens on `127.0.0.1` only and serves the web UI.
- Only requests addressed to `127.0.0.1`/`localhost` are served, and the WebSocket only accepts the
  server's own origin (protection against DNS rebinding and cross-site WebSocket hijacking).
- Every permission request from the agent (writing a file, running a command…) is shown in the UI and waits
  for your decision: agent-web-ui never approves anything on its own. The agent decides which actions need
  permission: GitHub Copilot CLI, for example, runs commands it considers read-only (such as `ls`) without
  asking.

It is designed to run inside WSL and be opened from a browser on Windows through WSL2's localhost forwarding,
but it works on any Linux or macOS machine.

### Planned for v1

- Chat with streamed responses and Markdown rendering (code blocks, diffs)
- Approve or reject each action the agent requests

## Requirements

- Node.js 22.12 or later
- An ACP agent, for example GitHub Copilot CLI, installed and signed in

## Development

```sh
npm install
npm run dev        # server + web UI with hot reload, using the mock agent
```

Open the URL printed by Vite. The repository includes a mock ACP agent (`packages/mock-agent`), so no
real agent account is needed for development or tests.

| Command             | Description                                 |
| ------------------- | ------------------------------------------- |
| `npm run build`     | Build all packages                          |
| `npm start`         | Start the built server (agent: Copilot CLI) |
| `npm run lint`      | ESLint                                      |
| `npm run typecheck` | TypeScript type checking                    |
| `npm run format`    | Format with Prettier                        |
| `npm test`          | Unit tests (Vitest)                         |
| `npm run e2e`       | End-to-end tests (Playwright, mock agent)   |

### Configuration

| Variable                | Default                 | Description                                                            |
| ----------------------- | ----------------------- | ---------------------------------------------------------------------- |
| `PORT`                  | `7420`                  | HTTP port (always bound to `127.0.0.1`)                                |
| `AGENT_COMMAND`         | `copilot --acp --stdio` | Agent command line, split on whitespace                                |
| `AGENT_CWD`             | current directory       | Working directory of the agent                                         |
| `WEB_ROOT`              | `packages/web/dist`     | Directory of the built web UI                                          |
| `EXTRA_ALLOWED_ORIGINS` | _(none)_                | Comma-separated extra origins allowed to open the WebSocket (dev only) |
| `AGENT_WEB_UI_DEBUG`    | _(unset)_               | Set to `1` to log a summary of every ACP message (prefix `[acp]`)      |

The agent command can also be given as arguments, which take precedence over `AGENT_COMMAND`:
`npm start -- node path/to/agent.js` or `agent-web-ui -- node path/to/agent.js`.

## Repository layout

```
packages/
  shared/      WebSocket protocol types shared by server and web UI
  server/      HTTP + WebSocket server, ACP client (the `agent-web-ui` command)
  web/         React + Vite web UI
  mock-agent/  Fake ACP agent for development and tests
e2e/           Playwright end-to-end tests
```

## License

[GPL-3.0-or-later](LICENSE)

This project is not affiliated with or endorsed by GitHub.
