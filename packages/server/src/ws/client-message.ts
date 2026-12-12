import type { ClientMessage } from '@agent-web-ui/shared';
import { z } from 'zod';

const MAX_PROMPT_LENGTH = 200_000;

const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('prompt'), text: z.string().min(1).max(MAX_PROMPT_LENGTH) }),
  z.object({ type: z.literal('cancel') }),
  z.object({ type: z.literal('new_conversation') }),
  z.object({
    type: z.literal('permission_response'),
    requestId: z.string().min(1).max(100),
    optionId: z.string().min(1).max(200).nullable(),
  }),
  z.object({
    type: z.literal('set_setting'),
    settingId: z.string().min(1).max(200),
    value: z.string().min(1).max(500),
  }),
]);

/** Parses and validates a raw WebSocket message; returns null if invalid. */
export function parseClientMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = clientMessageSchema.safeParse(data);
  return result.success ? result.data : null;
}
