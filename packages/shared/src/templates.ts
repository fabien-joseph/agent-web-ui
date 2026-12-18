/**
 * Conversation templates: a name, a pre-prompt sent in front of the first
 * message, a default folder and a title, with `{{variables}}` asked when a
 * conversation starts from it.
 */

/** A template as saved by the server. */
export interface ConversationTemplate {
  /** A UUID given by the server. */
  id: string;
  name: string;
  /** Sent in front of the first message of each conversation started from it. */
  prompt: string;
  /** Folder the conversations start in (absolute or `~/…`); default: the server's. */
  cwd?: string;
  /** Title of its conversations, with variables; default: the name and the variable values. */
  title?: string;
}

/** A template being created (no id) or changed. */
export type TemplateDraft = Omit<ConversationTemplate, 'id'> & { id?: string };

export const MAX_TEMPLATES = 100;
export const MAX_TEMPLATE_NAME_LENGTH = 80;
export const MAX_TEMPLATE_PROMPT_LENGTH = 20_000;
export const MAX_TEMPLATE_VARIABLE_LENGTH = 200;

/**
 * Filled by the server, not asked: the path of a file kept for the
 * conversation (`~/.local/share/agent-web-ui/notes/…`), where the pre-prompt
 * can ask the agent to keep its notes. It survives restarts, so a resumed
 * conversation finds it again.
 */
export const NOTES_VARIABLE = 'notes';

const VARIABLE = /\{\{\s*([A-Za-z][\w-]*)\s*\}\}/g;

/** The variables to ask for, in order of appearance (prompt then title), without `notes`. */
export function templateVariables(template: Pick<TemplateDraft, 'prompt' | 'title'>): string[] {
  const names: string[] = [];
  for (const text of [template.prompt, template.title ?? '']) {
    for (const match of text.matchAll(VARIABLE)) {
      const name = match[1] ?? '';
      if (name !== NOTES_VARIABLE && !names.includes(name)) names.push(name);
    }
  }
  return names;
}

/** Puts the values in; an unknown variable is left as written. */
export function fillTemplate(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(VARIABLE, (whole, name: string) =>
    Object.hasOwn(values, name) ? (values[name] ?? '') : whole,
  );
}

export function usesNotes(template: Pick<TemplateDraft, 'prompt'>): boolean {
  return [...template.prompt.matchAll(VARIABLE)].some((m) => m[1] === NOTES_VARIABLE);
}

/** The title of a conversation started from the template. */
export function templateTitle(
  template: Pick<TemplateDraft, 'name' | 'prompt' | 'title'>,
  values: Readonly<Record<string, string>>,
): string {
  if (template.title?.trim()) return fillTemplate(template.title, values).trim();
  const filled = templateVariables(template)
    .map((name) => values[name]?.trim() ?? '')
    .filter((v) => v !== '');
  return filled.length > 0 ? `${template.name} — ${filled.join(' · ')}` : template.name;
}

const OPEN = '<conversation_template name="';
const CLOSE = '</conversation_template>';

/**
 * The first message of a conversation started from a template: the pre-prompt
 * in a tagged block, then what the user wrote. The tag lets the page fold the
 * pre-prompt, also in a session resumed from the agent's own history.
 */
export function withTemplatePrompt(name: string, prompt: string, text: string): string {
  const safeName = name.replace(/["\n]/g, ' ');
  return `${OPEN}${safeName}">\n${prompt}\n${CLOSE}\n\n${text}`;
}

/** Splits a message written by `withTemplatePrompt`; null when it is not one. */
export function splitTemplatePrompt(
  text: string,
): { name: string; prompt: string; text: string } | null {
  if (!text.startsWith(OPEN)) return null;
  const nameEnd = text.indexOf('">\n', OPEN.length);
  if (nameEnd < 0) return null;
  const end = text.indexOf(`\n${CLOSE}`, nameEnd);
  if (end < 0) return null;
  const rest = text.slice(end + CLOSE.length + 1);
  return {
    name: text.slice(OPEN.length, nameEnd),
    prompt: text.slice(nameEnd + 3, end),
    text: rest.replace(/^\n{1,2}/, ''),
  };
}
