// ACP -> domain mapping. Pure functions, no I/O.
import type * as acp from '@agentclientprotocol/sdk';
import type {
  AgentEvent,
  PermissionOption,
  PermissionRequest,
  StopReason,
  ToolCall,
  ToolCallContent,
  ToolCallPatch,
  ToolKind,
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
  };
}

export function toToolCallPatch(update: acp.ToolCallUpdate): ToolCallPatch {
  const patch: ToolCallPatch = { id: update.toolCallId };
  if (update.title != null) patch.title = update.title;
  if (update.kind != null) patch.kind = toToolKind(update.kind);
  if (update.status != null) patch.status = update.status;
  if (update.content != null) patch.content = toToolCallContent(update.content);
  if (update.locations != null) patch.locations = update.locations.map((l) => l.path);
  return patch;
}

/** Maps a session update to a domain event, or null if it is not handled. */
export function toAgentEvent(update: acp.SessionUpdate): AgentEvent | null {
  switch (update.sessionUpdate) {
    case 'agent_message_chunk':
      return update.content.type === 'text'
        ? { type: 'message_chunk', text: update.content.text, ...messageIdOf(update) }
        : null;
    case 'agent_thought_chunk':
      return update.content.type === 'text'
        ? { type: 'thought_chunk', text: update.content.text, ...messageIdOf(update) }
        : null;
    case 'tool_call':
      return { type: 'tool_call', toolCall: toToolCall(update) };
    case 'tool_call_update':
      return { type: 'tool_call_update', toolCall: toToolCallPatch(update) };
    default:
      return null;
  }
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
  };
}

export function toStopReason(stopReason: acp.StopReason): StopReason {
  return stopReason;
}
