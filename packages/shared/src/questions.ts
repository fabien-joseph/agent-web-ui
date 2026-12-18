/**
 * Questions the agent asks the user as a form (ACP `elicitation/create`, form
 * mode; Copilot CLI's `ask_user` tool). Like permissions, they wait for the
 * user and are never answered on their behalf.
 */

export interface ChoiceOption {
  value: string;
  label: string;
  description?: string;
}

interface FieldBase {
  /** The key of the value in the answer. */
  name: string;
  title?: string;
  description?: string;
  required: boolean;
}

export type QuestionField =
  | (FieldBase & { kind: 'text'; default?: string; minLength?: number; maxLength?: number })
  | (FieldBase & {
      kind: 'number';
      integer: boolean;
      minimum?: number;
      maximum?: number;
      default?: number;
    })
  | (FieldBase & { kind: 'boolean'; default?: boolean })
  | (FieldBase & { kind: 'choice'; options: ChoiceOption[]; default?: string })
  | (FieldBase & {
      kind: 'multi';
      options: ChoiceOption[];
      minItems?: number;
      maxItems?: number;
      default?: string[];
    });

export interface QuestionRequest {
  /** What the agent asks. */
  message: string;
  /** Title of the form, when the agent gives one. */
  title?: string;
  fields: QuestionField[];
  /** The tool call that asks (Copilot's `ask_user`): the question is shown in its place. */
  toolCallId?: string;
}

export type AnswerValue = string | number | boolean | string[];

/** `decline`: the user skipped the question. A cancelled one (Stop) is dismissed instead. */
export type QuestionAnswer =
  { action: 'accept'; values: Record<string, AnswerValue> } | { action: 'decline' };

export type QuestionStatus = 'pending' | 'answered' | 'declined' | 'dismissed';

export const MAX_ANSWER_LENGTH = 20_000;
/** An "Other" answer among the checked boxes of a multiple choice. */
export const MAX_OTHER_LENGTH = 1000;

export function fieldLabel(field: QuestionField): string {
  return field.title?.trim() ? field.title.trim() : field.name;
}

/** Why the values do not answer the question, or null when they do. Checked on both sides. */
export function answerError(
  request: QuestionRequest,
  values: Readonly<Record<string, AnswerValue>>,
): string | null {
  for (const name of Object.keys(values)) {
    if (!request.fields.some((f) => f.name === name)) return `Unknown field: ${name}`;
  }
  for (const field of request.fields) {
    const label = fieldLabel(field);
    const value = Object.hasOwn(values, field.name) ? values[field.name] : undefined;
    if (value === undefined || value === '') {
      if (field.required) return `${label} is required`;
      continue;
    }
    switch (field.kind) {
      case 'text':
        if (typeof value !== 'string') return `${label} must be text`;
        if (value.length > MAX_ANSWER_LENGTH) return `${label} is too long`;
        if (field.minLength !== undefined && value.length < field.minLength)
          return `${label} needs at least ${String(field.minLength)} characters`;
        if (field.maxLength !== undefined && value.length > field.maxLength)
          return `${label} takes at most ${String(field.maxLength)} characters`;
        break;
      case 'number':
        if (typeof value !== 'number' || !Number.isFinite(value))
          return `${label} must be a number`;
        if (field.integer && !Number.isInteger(value)) return `${label} must be a whole number`;
        if (field.minimum !== undefined && value < field.minimum)
          return `${label} must be at least ${String(field.minimum)}`;
        if (field.maximum !== undefined && value > field.maximum)
          return `${label} must be at most ${String(field.maximum)}`;
        break;
      case 'boolean':
        if (typeof value !== 'boolean') return `${label} must be yes or no`;
        break;
      // A value that is none of the options is the user's own ("Other"):
      // Copilot CLI 1.0.129 passes it on to the model as written.
      case 'choice':
        if (typeof value !== 'string') return `${label}: choose one of the options`;
        if (value.length > MAX_ANSWER_LENGTH) return `${label} is too long`;
        break;
      case 'multi': {
        if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || v.trim() === ''))
          return `${label}: choose among the options`;
        if (value.some((v) => v.length > MAX_OTHER_LENGTH))
          return `${label}: the other answer is too long`;
        if (field.required && value.length === 0) return `${label} is required`;
        if (field.minItems !== undefined && value.length < field.minItems)
          return `${label}: choose at least ${String(field.minItems)}`;
        if (field.maxItems !== undefined && value.length > field.maxItems)
          return `${label}: choose at most ${String(field.maxItems)}`;
        break;
      }
    }
  }
  return null;
}

/**
 * A question answered with one click: a single choice or yes/no field. Its
 * choices can be offered where there is little room (the floating bubble).
 * `other`: a free answer is also possible (single choices, not yes/no).
 */
export function quickChoices(
  request: QuestionRequest,
): { field: string; options: { label: string; value: AnswerValue }[]; other: boolean } | null {
  const [field, ...others] = request.fields;
  if (!field || others.length > 0) return null;
  if (field.kind === 'choice' && field.options.length <= 4) {
    return {
      field: field.name,
      options: field.options.map((o) => ({ label: o.label, value: o.value })),
      other: true,
    };
  }
  if (field.kind === 'boolean') {
    return {
      field: field.name,
      options: [
        { label: 'Yes', value: true },
        { label: 'No', value: false },
      ],
      other: false,
    };
  }
  return null;
}

/** One line for the answer, e.g. in the chat once answered or in an export. */
export function describeAnswer(request: QuestionRequest, answer: QuestionAnswer): string {
  if (answer.action === 'decline') return 'Skipped';
  const parts: string[] = [];
  for (const field of request.fields) {
    const value = answer.values[field.name];
    if (value === undefined || value === '') continue;
    const shown =
      field.kind === 'choice'
        ? (field.options.find((o) => o.value === value)?.label ?? String(value))
        : field.kind === 'multi' && Array.isArray(value)
          ? value.map((v) => field.options.find((o) => o.value === v)?.label ?? v).join(', ')
          : typeof value === 'boolean'
            ? value
              ? 'Yes'
              : 'No'
            : String(value);
    parts.push(request.fields.length > 1 ? `${fieldLabel(field)}: ${shown}` : shown);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Answered';
}
