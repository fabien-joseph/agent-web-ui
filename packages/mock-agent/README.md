# @agent-web-ui/mock-agent

A fake [ACP](https://agentclientprotocol.com) agent speaking JSON-RPC (NDJSON) over stdio, built with
`@agentclientprotocol/sdk`. Used for development, unit tests, end-to-end tests and CI, so that no real
agent account is needed.

```sh
node packages/mock-agent/dist/bin.js
```

Like Copilot CLI in stdio mode, it exits when stdin closes. Logs go to stderr only.

## Scenarios

The scenario is chosen by the **first word** of the prompt:

| First word    | Behavior                                                                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| _(anything)_  | Streams a Markdown answer with a code block and a diff; first lists the attached images                                                                                               |
| `permission`  | Reports an `edit` tool call with a diff, asks permission, then completes or fails it                                                                                                  |
| `permissions` | Asks permission to edit two files at once (both requests wait together), then reports the edited files                                                                                |
| `question`    | Asks one question with two choices (Red, Blue) like Copilot CLI's `ask_user`: an `ask_user` tool call, then `elicitation/create` (form mode) tied to it; answers with what was chosen |
| `form`        | Asks one question as a form with several fields (required text and integer, yes/no, titled choices, multi-select)                                                                     |
| `error`       | Fails the prompt with a JSON-RPC internal error                                                                                                                                       |
| `crash`       | Exits the process with code 1                                                                                                                                                         |
| `slow`        | Streams a chunk every 50 ms for a long time; use it to test `session/cancel`                                                                                                          |
| `settings`    | Reports the current mode and model                                                                                                                                                    |
| `plan`        | Switches itself to Plan mode, like a `/plan` command                                                                                                                                  |
| `todo`        | Works through a three-step plan, sending a `plan` update after each step                                                                                                              |
| `run`         | Asks to run `npm` (not again once always allowed), then streams growing output; `run fail` exits with 1                                                                               |
| `subagents`   | Two sub-agents work in parallel like Copilot CLI (`_meta["github.com/copilot"].agentId`): interleaved tool calls and answers                                                          |

## Prompt during a turn

Like Copilot CLI, a `session/prompt` sent while a turn runs cancels that turn
(it ends with `cancelled`) and starts the new one.

## File links

A prompt's `resource_link` blocks (files mentioned with `@`) are listed at the
start of the answer: `I received N file link(s): name (uri); ...`.

## Attached files

Embedded `resource` blocks (PDFs attached by the user) are listed as
`I received N embedded file(s): name (mimeType); ...`, and text files attached in
the message (`<attached_file name="…">` text blocks) as
`I read N attached text file(s): name; ...`; they do not count as what the user said.
The mock advertises `promptCapabilities.embeddedContext`.

## Past sessions

The mock supports `session/list` and `session/load`, and loading a session
replays its messages as `user_message_chunk` and `agent_message_chunk` updates.
Like Copilot CLI, which keeps sessions on disk, the mock saves them (without
"Always allow") as JSON files in `MOCK_AGENT_SESSIONS_DIR`, by default
`$TMPDIR/mock-agent-sessions-<parent pid>`: every mock started by one
agent-web-ui server (one per conversation) can list and load them.

With `MOCK_AGENT_ENDLESS_LIST=1`, `session/list` always returns a next cursor,
like a misbehaving agent.

## Refused folders

`session/new` fails for a folder whose name starts with `refused-`, like an
agent that does not trust a folder.

In a folder whose name starts with `slow-start-`, `session/new` takes 1.5 s, like
Copilot CLI creating a session.

## Configuration

| Variable                  | Default                                    | Description                                                                 |
| ------------------------- | ------------------------------------------ | --------------------------------------------------------------------------- |
| `MOCK_AGENT_DELAY_MS`     | `20`                                       | Delay between streamed chunks (ms)                                          |
| `MOCK_AGENT_IMAGES`       | `1`                                        | `0` stops advertising image support (`promptCapabilities.image`)            |
| `MOCK_AGENT_SESSIONS_DIR` | `$TMPDIR/mock-agent-sessions-<parent pid>` | Folder where sessions are saved, shared by the mock processes of one server |

## In-process use

`createMockAgent(options)` returns an SDK `AgentApp`, which a test can connect to a client in memory with
`client(...).connect(createMockAgent())`.
