import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import {
  MAX_TEMPLATE_NAME_LENGTH,
  MAX_TEMPLATE_PROMPT_LENGTH,
  MAX_TEMPLATES,
  MAX_TITLE_LENGTH,
  type ConversationTemplate,
  type TemplateDraft,
} from '@agent-web-ui/shared';
import { z } from 'zod';

/** `$XDG_CONFIG_HOME/agent-web-ui/templates.json`, else `~/.config/agent-web-ui/templates.json`. */
export function defaultTemplatesFile(env: NodeJS.ProcessEnv = process.env): string {
  const config = env.XDG_CONFIG_HOME ?? path.join(homedir(), '.config');
  return path.join(config, 'agent-web-ui', 'templates.json');
}

/** `$XDG_DATA_HOME/agent-web-ui/notes`, else `~/.local/share/agent-web-ui/notes`. */
export function defaultNotesDir(env: NodeJS.ProcessEnv = process.env): string {
  const data = env.XDG_DATA_HOME ?? path.join(homedir(), '.local', 'share');
  return path.join(data, 'agent-web-ui', 'notes');
}

export class TemplateError extends Error {}

const templateSchema = z.object({
  id: z.string().min(1).max(200),
  name: z.string().min(1).max(MAX_TEMPLATE_NAME_LENGTH),
  prompt: z.string().max(MAX_TEMPLATE_PROMPT_LENGTH),
  cwd: z.string().max(4096).optional(),
  title: z
    .string()
    .max(MAX_TITLE_LENGTH * 2)
    .optional(),
});

const fileSchema = z.object({
  version: z.literal(1),
  templates: z.array(templateSchema).max(MAX_TEMPLATES),
});

/** Trims a draft and drops its empty optional fields. */
function clean(draft: TemplateDraft, id: string): ConversationTemplate {
  const name = draft.name.replace(/\s+/g, ' ').trim();
  if (name === '') throw new TemplateError('A template needs a name');
  const prompt = draft.prompt.trim();
  if (prompt === '') throw new TemplateError('A template needs a pre-prompt');
  const cwd = draft.cwd?.trim();
  const title = draft.title?.replace(/\s+/g, ' ').trim();
  return {
    id,
    name,
    prompt,
    ...(cwd ? { cwd } : {}),
    ...(title ? { title } : {}),
  };
}

/**
 * The templates, kept in a JSON file the user may also edit by hand: read
 * again on each use, written whole (through a temporary file). A file that
 * cannot be read is never overwritten.
 */
export class TemplateStore {
  /** Changes one at a time: each reads what the previous one wrote. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly file: string) {}

  async list(): Promise<ConversationTemplate[]> {
    let raw: string;
    try {
      raw = await readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw new TemplateError(
        `Cannot read ${this.file}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch (error) {
      throw new TemplateError(
        `${this.file} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const parsed = fileSchema.safeParse(data);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const where = issue && issue.path.length > 0 ? ` at ${issue.path.join('.')}` : '';
      throw new TemplateError(
        `${this.file} is not a valid templates file${where}: ${issue?.message ?? 'invalid'}`,
      );
    }
    return parsed.data.templates.map((t) => ({ ...t }));
  }

  async get(id: string): Promise<ConversationTemplate | undefined> {
    return (await this.list()).find((t) => t.id === id);
  }

  /** Creates (no `id`) or replaces a template; returns the saved one. */
  save(draft: TemplateDraft): Promise<ConversationTemplate> {
    return this.change((templates) => {
      if (draft.id === undefined) {
        if (templates.length >= MAX_TEMPLATES) {
          throw new TemplateError(`At most ${String(MAX_TEMPLATES)} templates`);
        }
        const created = clean(draft, randomUUID());
        return { templates: [...templates, created], result: created };
      }
      const index = templates.findIndex((t) => t.id === draft.id);
      if (index < 0) throw new TemplateError('This template no longer exists');
      const changed = clean(draft, draft.id);
      return { templates: templates.with(index, changed), result: changed };
    });
  }

  async delete(id: string): Promise<void> {
    await this.change((templates) => ({
      templates: templates.filter((t) => t.id !== id),
      result: undefined,
    }));
  }

  private change<T>(
    apply: (templates: ConversationTemplate[]) => { templates: ConversationTemplate[]; result: T },
  ): Promise<T> {
    const run = this.queue.then(async () => {
      const { templates, result } = apply(await this.list());
      await mkdir(path.dirname(this.file), { recursive: true });
      const temporary = `${this.file}.${String(process.pid)}.tmp`;
      await writeFile(temporary, `${JSON.stringify({ version: 1, templates }, null, 2)}\n`);
      await rename(temporary, this.file);
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}

/** A file name from a title: lowercase letters, digits and dashes. */
export function slugify(text: string, fallback = 'conversation'): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
  return slug === '' ? fallback : slug;
}

/**
 * Creates the (empty) notes file of a conversation started from a template:
 * `<notes dir>/<template>/<title>.md`, with `-2`, `-3`… when the name is
 * taken. Created at once, so that two conversations never share one.
 */
export async function createNotesFile(
  notesDir: string,
  templateName: string,
  title: string,
): Promise<string> {
  const dir = path.join(notesDir, slugify(templateName, 'template'));
  await mkdir(dir, { recursive: true });
  const base = slugify(title);
  for (let n = 1; ; n++) {
    const file = path.join(dir, n === 1 ? `${base}.md` : `${base}-${String(n)}.md`);
    try {
      const handle = await open(file, 'wx');
      await handle.close();
      return file;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || n >= 1000) throw error;
    }
  }
}
