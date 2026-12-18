import type { SlashCommand } from '@omniscient/shared';

/**
 * Commands that would let the agent act without asking (rule: every
 * permission goes through the UI). They are not offered, and a message
 * starting with one is refused. `/permissions` stays usable to show or
 * reset the permission mode.
 */
const BLOCKED = new Set(['allow-all', 'autopilot', 'yolo']);
const PERMISSIONS_SAFE_ARGS = new Set(['', 'show', 'default']);

/** Offered by Copilot but replaced by the UI (the model picker). */
const HIDDEN = new Set(['model']);

function parse(text: string): { name: string; args: string } | null {
  const match = /^\s*\/([\w-]+)(?:\s+([\s\S]*))?$/.exec(text);
  return match ? { name: (match[1] ?? '').toLowerCase(), args: (match[2] ?? '').trim() } : null;
}

/** Why the message is refused, or null if it may be sent. */
export function refusedCommand(text: string): string | null {
  const command = parse(text);
  if (!command) return null;
  if (
    BLOCKED.has(command.name) ||
    (command.name === 'permissions' && !PERMISSIONS_SAFE_ARGS.has(command.args.toLowerCase()))
  ) {
    return `/${command.name} is disabled here: it would let the agent act without asking.`;
  }
  return null;
}

/**
 * Handled by Omniscient itself, not sent to the agent: Copilot CLI has no
 * `/clear` over ACP (1.0.129: the text goes to the model, which keeps its
 * memory). It starts a fresh agent session in the same conversation.
 */
export const CLEAR_COMMAND: SlashCommand = {
  name: 'clear',
  description:
    'Start a fresh context: the agent forgets this conversation, and the chat is cleared',
};

export function isClearCommand(text: string): boolean {
  const command = parse(text);
  return command?.name === CLEAR_COMMAND.name && command.args === '';
}

/** The agent's commands the UI may offer, with Omniscient's own `/clear`. */
export function offeredCommands(commands: readonly SlashCommand[]): SlashCommand[] {
  const offered = commands.filter(
    (c) =>
      !BLOCKED.has(c.name) &&
      !HIDDEN.has(c.name) &&
      c.name !== 'permissions' &&
      c.name !== CLEAR_COMMAND.name,
  );
  return [CLEAR_COMMAND, ...offered];
}
