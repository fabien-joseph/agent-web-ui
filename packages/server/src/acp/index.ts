// ACP adapter: the only module allowed to import @agentclientprotocol/sdk.
// Everything exported here uses domain types from @agent-web-ui/shared.
export {
  AgentStartError,
  SettingNotAllowedError,
  startAgent,
  type AgentAttachment,
  type AgentExit,
  type AgentLaunchOptions,
  type AgentProcess,
  type AgentSession,
  type SessionHandlers,
} from './agent-process.js';
