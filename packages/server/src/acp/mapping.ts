// ACP -> domain mapping. Pure functions, no I/O.
import type * as acp from '@agentclientprotocol/sdk';
import {
  IMAGE_MIME_TYPES,
  type AgentEvent,
  type ImageMimeType,
  type PermissionOption,
  type PermissionRequest,
  type SessionSetting,
  type SettingCategory,
  type SettingOption,
  type StopReason,
  type ToolCall,
  type ToolCallContent,
  type ToolCallPatch,
  type ToolKind,
} from '@agent-web-ui/shared';

const TOOL_KINDS: ReadonlySet<string> = new Set<ToolKind>([
  'read',
  'edit',
  'delete',
  'move',
  'search',
  'execute',
  'think',
  'fetch',
  'other',
]);

export function toToolKind(kind: acp.ToolKind | null | undefined): ToolKind {
  return kind && TOOL_KINDS.has(kind) ? (kind as ToolKind) : 'other';
}

export function toToolCallContent(content: readonly acp.ToolCallContent[]): ToolCallContent[] {
  const result: ToolCallContent[] = [];
  for (const item of content) {
    if (item.type === 'diff') {
      result.push({
        type: 'diff',
        path: item.path,
        oldText: item.oldText ?? null,
        newText: item.newText,
      });
    } else if (item.type === 'content' && item.content.type === 'text') {
      result.push({ type: 'text', text: item.content.text });
    }
    // terminal and session references are not supported yet.
  }
  return result;
}

export function toToolCall(toolCall: acp.ToolCall): ToolCall {
  return {
    id: toolCall.toolCallId,
    title: toolCall.title,
    kind: toToolKind(toolCall.kind),
    status: toolCall.status ?? 'pending',
    content: toToolCallContent(toolCall.content ?? []),
    locations: (toolCall.locations ?? []).map((location) => location.path),
    ...commandOf(toolCall.rawInput),
    ...agentIdOf(toolCall),
    ...startedAgentOf(toolCall.rawOutput),
  };
}

/**
 * The sub-agent behind an update. Copilot CLI (1.0.128) marks everything a
 * sub-agent does with `_meta["github.com/copilot"].agentId`: the id of the
 * tool call that runs it (e.g. `search_code_subagent`), or the id its `task`
 * tool reported. Updates from the main agent have none.
 */
function agentIdOf(update: { _meta?: Record<string, unknown> | null }): { agentId?: string } {
  const copilot = update._meta?.['github.com/copilot'];
  if (typeof copilot !== 'object' || copilot === null || !('agentId' in copilot)) return {};
  const agentId: unknown = copilot.agentId;
  return typeof agentId === 'string' && agentId !== '' ? { agentId } : {};
}

/**
 * The sub-agent named by Copilot's `task` tool output: at once in background
 * mode ("Agent started in background with agent_id: <id>. …"), or at the end
 * in sync mode ("Agent response (agent_id: <id>):\n\n<its answer>").
 */
const AGENT_STARTED =
  /^Agent (?:started in background with agent_id: |response \(agent_id: )([\w-]+)/;

function startedAgentOf(rawOutput: unknown): { startedAgentId?: string } {
  if (typeof rawOutput !== 'object' || rawOutput === null || !('content' in rawOutput)) return {};
  const content: unknown = rawOutput.content;
  const match = typeof content === 'string' ? AGENT_STARTED.exec(content) : null;
  return match?.[1] ? { startedAgentId: match[1] } : {};
}

/** The command line in a tool's raw input (`{ command: string }`), if any. */
function commandOf(rawInput: unknown): { command?: string } {
  if (typeof rawInput !== 'object' || rawInput === null || !('command' in rawInput)) return {};
  const command: unknown = rawInput.command;
  return typeof command === 'string' && command !== '' ? { command } : {};
}

export function toToolCallPatch(update: acp.ToolCallUpdate): ToolCallPatch {
  const patch: ToolCallPatch = { id: update.toolCallId };
  if (update.title != null) patch.title = update.title;
  if (update.kind != null) patch.kind = toToolKind(update.kind);
  if (update.status != null) patch.status = update.status;
  if (update.content != null) patch.content = toToolCallContent(update.content);
  if (update.locations != null) patch.locations = update.locations.map((l) => l.path);
  const { command } = commandOf(update.rawInput);
  if (command !== undefined) patch.command = command;
  const { agentId } = agentIdOf(update);
  if (agentId !== undefined) patch.agentId = agentId;
  const { startedAgentId } = startedAgentOf(update.rawOutput);
  if (startedAgentId !== undefined) patch.startedAgentId = startedAgentId;
  return patch;
}

/** Maps a session update to a domain event, or null if it is not handled. */
export function toAgentEvent(update: acp.SessionUpdate): AgentEvent | null {
  switch (update.sessionUpdate) {
    case 'agent_message_chunk':
      return update.content.type === 'text'
        ? {
            type: 'message_chunk',
            text: update.content.text,
            ...messageIdOf(update),
            ...agentIdOf(update),
          }
        : null;
    case 'user_message_chunk':
      if (update.content.type === 'text') {
        return { type: 'user_message_chunk', text: update.content.text };
      }
      return update.content.type === 'image' && isImageMimeType(update.content.mimeType)
        ? {
            type: 'user_message_chunk',
            image: { mimeType: update.content.mimeType, data: update.content.data },
          }
        : null;
    case 'agent_thought_chunk':
      return update.content.type === 'text'
        ? {
            type: 'thought_chunk',
            text: update.content.text,
            ...messageIdOf(update),
            ...agentIdOf(update),
          }
        : null;
    case 'tool_call':
      return { type: 'tool_call', toolCall: toToolCall(update) };
    case 'tool_call_update':
      return { type: 'tool_call_update', toolCall: toToolCallPatch(update) };
    case 'usage_update':
      return {
        type: 'usage_update',
        usage: {
          usedTokens: update.used,
          contextSize: update.size,
          ...(update.cost
            ? { cost: { amount: update.cost.amount, currency: update.cost.currency } }
            : {}),
        },
      };
    case 'available_commands_update':
      return {
        type: 'commands_update',
        commands: update.availableCommands.map((command) => ({
          name: command.name,
          description: command.description,
          ...(command.input && 'hint' in command.input ? { hint: command.input.hint } : {}),
        })),
      };
    case 'plan':
      return {
        type: 'plan',
        entries: update.entries.map((entry) => ({
          content: entry.content,
          status: entry.status,
          priority: entry.priority,
        })),
      };
    default:
      return null;
  }
}

function isImageMimeType(value: string): value is ImageMimeType {
  return (IMAGE_MIME_TYPES as readonly string[]).includes(value);
}

function messageIdOf(chunk: acp.ContentChunk): { messageId?: string } {
  return chunk.messageId ? { messageId: chunk.messageId } : {};
}

export function toPermissionRequest(request: acp.RequestPermissionRequest): PermissionRequest {
  return {
    toolCall: toToolCallPatch(request.toolCall),
    options: request.options.map((option): PermissionOption => ({
      id: option.optionId,
      label: option.name,
      kind: option.kind,
    })),
    ...commandsOf(request.toolCall.rawInput),
  };
}

/** The programs of a shell command (`rawInput.commands`, Copilot CLI), if any. */
function commandsOf(rawInput: unknown): { commands?: string[] } {
  if (typeof rawInput !== 'object' || rawInput === null || !('commands' in rawInput)) return {};
  const commands: unknown = rawInput.commands;
  if (!Array.isArray(commands)) return {};
  const names = commands.filter((c): c is string => typeof c === 'string' && c !== '');
  return names.length > 0 ? { commands: names } : {};
}

export function toStopReason(stopReason: acp.StopReason): StopReason {
  return stopReason;
}

/**
 * Known settings that agents send without a category, and the category they
 * belong to. Copilot CLI's `contextTier` (context window size, offered by some
 * models) changes cost and context, not what the agent may do: safe to show.
 */
const UNCATEGORIZED_SETTINGS: ReadonlyMap<string, SettingCategory> = new Map([
  ['contextTier', 'context_size'],
]);

const SETTING_CATEGORIES: ReadonlySet<string> = new Set<SettingCategory>([
  'mode',
  'model',
  'thought_level',
  'context_size',
]);

/**
 * Options that let the agent act without asking for permission, such as
 * Copilot's Autopilot mode ("enables allow-all"). agent-web-ui never offers them.
 */
const UNSAFE_OPTION = /autopilot|allow[-_ ]?all|yolo/i;

function isUnsafeOption(option: acp.SessionConfigSelectOption): boolean {
  return [option.value, option.name, option.description ?? ''].some((text) =>
    UNSAFE_OPTION.test(text),
  );
}

/** Copilot reports each model's premium request multiplier in `_meta.copilotUsage`. */
function costOf(option: acp.SessionConfigSelectOption): string | undefined {
  const usage = option._meta?.copilotUsage;
  return typeof usage === 'string' && usage.trim() !== '' ? usage.trim().slice(0, 32) : undefined;
}

function flattenOptions(options: acp.SessionConfigSelectOptions): acp.SessionConfigSelectOption[] {
  return options.flatMap((item) => ('group' in item ? item.options : [item]));
}

/**
 * Maps the agent's config options to the settings shown in the UI: only
 * single-choice mode, model and reasoning effort (`thought_level`) settings. Other categories (e.g. Copilot's
 * `permissions`) are never exposed, and unsafe options are left out unless
 * currently selected, where they are flagged `unsafe`.
 */
export function toSessionSettings(
  configOptions: readonly acp.SessionConfigOption[] | null | undefined,
): SessionSetting[] {
  const settings: SessionSetting[] = [];
  for (const option of configOptions ?? []) {
    const category = option.category ?? UNCATEGORIZED_SETTINGS.get(option.id);
    if (option.type !== 'select' || !category || !SETTING_CATEGORIES.has(category)) {
      continue;
    }
    const options: SettingOption[] = [];
    const seen = new Set<string>();
    for (const choice of flattenOptions(option.options)) {
      // Copilot CLI 1.0.124 lists its "auto" model twice; only the second
      // entry carries the cost.
      if (seen.has(choice.value)) {
        const first = options.find((o) => o.value === choice.value);
        const cost = costOf(choice);
        if (first && first.cost === undefined && cost !== undefined) first.cost = cost;
        continue;
      }
      seen.add(choice.value);
      const cost = costOf(choice);
      const unsafe = isUnsafeOption(choice);
      if (unsafe && choice.value !== option.currentValue) continue;
      options.push({
        value: choice.value,
        name: choice.name,
        ...(choice.description ? { description: choice.description } : {}),
        ...(cost === undefined ? {} : { cost }),
        ...(unsafe ? { unsafe: true as const } : {}),
      });
    }
    settings.push({
      id: option.id,
      name: option.name,
      category: category as SettingCategory,
      currentValue: option.currentValue,
      options,
    });
  }
  return settings;
}

/** Whether the user may set `settingId` to `value`: offered and not unsafe. */
export function isSettingChoiceAllowed(
  settings: readonly SessionSetting[],
  settingId: string,
  value: string,
): boolean {
  const setting = settings.find((s) => s.id === settingId);
  const option = setting?.options.find((o) => o.value === value);
  return option !== undefined && option.unsafe !== true;
}
