import {
  NOTES_VARIABLE,
  templateTitle,
  templateVariables,
  type ConversationTemplate,
  type TemplateDraft,
} from '@agent-web-ui/shared';
import { useEffect, useId, useState, type ReactNode, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import type { TemplateList } from '../chat/state.ts';
import { CopyIcon, FolderIcon, PencilIcon, PenIcon, TemplateIcon, TrashIcon } from './icons.tsx';
import { Tooltip } from './Tooltip.tsx';

type View =
  | { name: 'menu' }
  | { name: 'list' }
  | { name: 'start'; id: string }
  | { name: 'edit'; draft: TemplateDraft; back: 'menu' | 'list' };

interface NewConversationDialogProps {
  /** The templates, once the server sent them. */
  templates: TemplateList | null;
  /** Error of the latest refused start (`n` increases with each one). */
  error: { n: number; text: string } | null;
  onListTemplates: () => void;
  onSaveTemplate: (template: TemplateDraft) => void;
  onDeleteTemplate: (id: string) => void;
  onStart: (templateId: string, values: Record<string, string>) => void;
  /** Goes on with the folder picker (this dialog closes). */
  onPickFolder: () => void;
  onCancel: () => void;
}

const EMPTY_DRAFT: TemplateDraft = { name: '', prompt: '', cwd: '', title: '' };

/**
 * The ways to start a conversation besides the plain one: in a folder, from a
 * template, or by creating a template; templates are also changed here.
 */
export function NewConversationDialog(props: NewConversationDialogProps) {
  const { templates, onListTemplates, onCancel } = props;
  const uid = useId();
  const [view, setView] = useState<View>({ name: 'menu' });

  // Read again each time: the file may have been edited by hand.
  useEffect(() => {
    onListTemplates();
  }, [onListTemplates]);

  const titleId = `${uid}-title`;
  const editing = view.name === 'edit';
  let title: string;
  let body: ReactNode;
  switch (view.name) {
    case 'menu':
      title = 'Start a conversation';
      body = (
        <Menu
          onPickFolder={props.onPickFolder}
          onTemplates={() => {
            setView({ name: 'list' });
          }}
          onCreate={() => {
            setView({ name: 'edit', draft: EMPTY_DRAFT, back: 'menu' });
          }}
        />
      );
      break;
    case 'list':
      title = 'Start from a template';
      body = (
        <TemplateListView
          templates={templates}
          onStart={(id) => {
            setView({ name: 'start', id });
          }}
          onEdit={(draft) => {
            setView({ name: 'edit', draft, back: 'list' });
          }}
          onDelete={props.onDeleteTemplate}
          onBack={() => {
            setView({ name: 'menu' });
          }}
        />
      );
      break;
    case 'start': {
      const template = templates?.items.find((t) => t.id === view.id);
      title = template ? template.name : 'Start from a template';
      body = template ? (
        <StartView
          key={template.id}
          template={template}
          error={props.error}
          onStart={props.onStart}
          onBack={() => {
            setView({ name: 'list' });
          }}
        />
      ) : (
        <>
          <p className="template-empty">This template no longer exists.</p>
          <div className="folder-actions">
            <button
              type="button"
              className="btn btn-allow-soft"
              onClick={() => {
                setView({ name: 'list' });
              }}
            >
              Back
            </button>
          </div>
        </>
      );
      break;
    }
    case 'edit':
      title = view.draft.id === undefined ? 'New template' : 'Edit template';
      body = (
        <EditView
          draft={view.draft}
          templates={templates}
          onSave={props.onSaveTemplate}
          onSaved={() => {
            setView({ name: 'list' });
          }}
          onBack={() => {
            setView(view.back === 'menu' ? { name: 'menu' } : { name: 'list' });
          }}
        />
      );
      break;
  }

  return createPortal(
    <div
      className="folder-backdrop"
      onMouseDown={(e) => {
        // A template being written is not lost to a stray click.
        if (e.target === e.currentTarget && !editing) onCancel();
      }}
    >
      <div
        className="folder-dialog new-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="new-dialog"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
      >
        <h2 id={titleId} className="folder-title">
          {title}
        </h2>
        {body}
      </div>
    </div>,
    document.body,
  );
}

function Menu({
  onPickFolder,
  onTemplates,
  onCreate,
}: {
  onPickFolder: () => void;
  onTemplates: () => void;
  onCreate: () => void;
}) {
  return (
    <div className="new-menu">
      <MenuChoice
        icon={<FolderIcon size={18} />}
        label="In a folder…"
        detail="Pick the folder the agent works in"
        testId="new-choice-folder"
        autoFocus
        onClick={onPickFolder}
      />
      <MenuChoice
        icon={<TemplateIcon size={18} />}
        label="From a template…"
        detail="A saved pre-prompt, folder and title"
        testId="new-choice-template"
        onClick={onTemplates}
      />
      <MenuChoice
        icon={<PenIcon size={18} />}
        label="New template…"
        detail="Save a pre-prompt to start conversations from"
        testId="new-choice-create"
        onClick={onCreate}
      />
    </div>
  );
}

function MenuChoice(props: {
  icon: ReactNode;
  label: string;
  detail: string;
  testId: string;
  autoFocus?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="new-choice"
      data-testid={props.testId}
      autoFocus={props.autoFocus}
      onClick={props.onClick}
    >
      <span className="new-choice-icon">{props.icon}</span>
      <span className="new-choice-text">
        <span className="new-choice-label">{props.label}</span>
        <span className="new-choice-detail">{props.detail}</span>
      </span>
    </button>
  );
}

function TemplateListView({
  templates,
  onStart,
  onEdit,
  onDelete,
  onBack,
}: {
  templates: TemplateList | null;
  onStart: (id: string) => void;
  onEdit: (draft: TemplateDraft) => void;
  onDelete: (id: string) => void;
  onBack: () => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const items = templates?.items ?? [];
  return (
    <>
      {templates?.error ? (
        <div className="folder-error" role="alert" data-testid="template-error">
          {templates.error}
        </div>
      ) : null}
      {templates === null ? (
        <p className="template-empty">Loading…</p>
      ) : items.length === 0 ? (
        <p className="template-empty">No template yet.</p>
      ) : (
        <ul className="template-list" aria-label="Templates">
          {items.map((t, i) => (
            <li key={t.id} className="template-row" data-testid="template-item">
              <button
                type="button"
                className="template-open"
                data-testid="template-open"
                autoFocus={i === 0}
                onClick={() => {
                  onStart(t.id);
                }}
              >
                <span className="template-name">{t.name}</span>
                <span className="template-folder">{t.cwd ?? 'Default folder'}</span>
              </button>
              {confirming === t.id ? (
                <span className="template-confirm">
                  Delete?
                  <button
                    type="button"
                    className="btn btn-sm btn-reject"
                    data-testid="template-delete-confirm"
                    onClick={() => {
                      setConfirming(null);
                      onDelete(t.id);
                    }}
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-allow-soft"
                    onClick={() => {
                      setConfirming(null);
                    }}
                  >
                    Keep
                  </button>
                </span>
              ) : (
                <span className="template-actions">
                  <RowAction
                    label={`Edit ${t.name}`}
                    onClick={() => {
                      onEdit(toDraft(t));
                    }}
                  >
                    <PencilIcon size={14} />
                  </RowAction>
                  <RowAction
                    label={`Duplicate ${t.name}`}
                    onClick={() => {
                      onEdit({ ...toDraft(t), id: undefined, name: `${t.name} (copy)` });
                    }}
                  >
                    <CopyIcon size={14} />
                  </RowAction>
                  <RowAction
                    label={`Delete ${t.name}`}
                    onClick={() => {
                      setConfirming(t.id);
                    }}
                  >
                    <TrashIcon size={14} />
                  </RowAction>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="folder-actions">
        <button type="button" className="btn btn-allow-soft" onClick={onBack}>
          Back
        </button>
        <button
          type="button"
          className="btn btn-allow-soft"
          data-testid="template-create"
          onClick={() => {
            onEdit(EMPTY_DRAFT);
          }}
        >
          New template…
        </button>
      </div>
    </>
  );
}

function RowAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip content={label}>
      <button type="button" className="icon-btn icon-btn-sm" aria-label={label} onClick={onClick}>
        {children}
      </button>
    </Tooltip>
  );
}

function toDraft(t: ConversationTemplate): TemplateDraft {
  return { id: t.id, name: t.name, prompt: t.prompt, cwd: t.cwd ?? '', title: t.title ?? '' };
}

function StartView({
  template,
  error,
  onStart,
  onBack,
}: {
  template: ConversationTemplate;
  error: { n: number; text: string } | null;
  onStart: (templateId: string, values: Record<string, string>) => void;
  onBack: () => void;
}) {
  const uid = useId();
  const variables = templateVariables(template);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(variables.map((v) => [v, ''])),
  );
  const [starting, setStarting] = useState(false);
  const [baseline, setBaseline] = useState(error?.n ?? 0);
  const filled = variables.every((v) => (values[v] ?? '').trim() !== '');
  const shownError = starting && error && error.n > baseline ? error.text : undefined;

  const submit = (e: SyntheticEvent) => {
    e.preventDefault();
    if (!filled) return;
    setBaseline(error?.n ?? 0);
    setStarting(true);
    onStart(template.id, values);
  };

  return (
    <form onSubmit={submit} data-testid="template-start">
      {variables.map((name, i) => (
        <label key={name} className="template-field">
          <span className="template-label">{name}</span>
          <input
            className="folder-input"
            data-testid="template-value"
            autoFocus={i === 0}
            autoComplete="off"
            spellCheck={false}
            value={values[name] ?? ''}
            onChange={(e) => {
              setValues({ ...values, [name]: e.target.value });
              setStarting(false);
            }}
          />
        </label>
      ))}
      <dl className="template-summary">
        <dt>Title</dt>
        <dd data-testid="template-title-preview">{templateTitle(template, values)}</dd>
        <dt>Folder</dt>
        <dd className="mono">{template.cwd ?? 'Default folder'}</dd>
      </dl>
      <details className="template-preview">
        <summary>Pre-prompt</summary>
        <pre id={`${uid}-prompt`}>{template.prompt}</pre>
      </details>
      <div className="folder-error" role="alert" data-testid="template-error">
        {shownError}
      </div>
      <div className="folder-actions">
        <button type="button" className="btn btn-allow-soft" onClick={onBack}>
          Back
        </button>
        <button
          type="submit"
          className="btn btn-allow"
          data-testid="template-start-button"
          autoFocus={variables.length === 0}
          disabled={!filled || (starting && shownError === undefined)}
        >
          Start
        </button>
      </div>
    </form>
  );
}

function EditView({
  draft: initial,
  templates,
  onSave,
  onSaved,
  onBack,
}: {
  draft: TemplateDraft;
  templates: TemplateList | null;
  onSave: (template: TemplateDraft) => void;
  onSaved: () => void;
  onBack: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  /** The `templates` count when Save was clicked: the next answer is the save's. */
  const [savingAt, setSavingAt] = useState<number | null>(null);
  const answered = savingAt !== null && (templates?.n ?? 0) > savingAt ? templates : null;
  const error = answered?.error ?? null;
  const saved = answered !== null && answered.error === null;
  useEffect(() => {
    if (saved) onSaved();
  }, [saved, onSaved]);

  const set = (field: keyof TemplateDraft) => (value: string) => {
    setDraft({ ...draft, [field]: value });
    setSavingAt(null);
  };
  const valid = draft.name.trim() !== '' && draft.prompt.trim() !== '';
  const variables = templateVariables(draft);

  return (
    <form
      data-testid="template-edit"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        setSavingAt(templates?.n ?? 0);
        onSave(draft);
      }}
    >
      <Field label="Name">
        <input
          className="folder-input template-text"
          data-testid="template-name"
          autoFocus
          maxLength={80}
          value={draft.name}
          placeholder="Bug fixing"
          onChange={(e) => {
            set('name')(e.target.value);
          }}
        />
      </Field>
      <Field label="Title" hint="Of each conversation; empty: the name and the values">
        <input
          className="folder-input template-text"
          data-testid="template-title"
          maxLength={200}
          value={draft.title ?? ''}
          placeholder="Bug fix — {{issue}}"
          onChange={(e) => {
            set('title')(e.target.value);
          }}
        />
      </Field>
      <Field label="Folder" hint="Where its conversations start; empty: the server's">
        <input
          className="folder-input"
          data-testid="template-folder"
          spellCheck={false}
          value={draft.cwd ?? ''}
          placeholder="~/work/project"
          onChange={(e) => {
            set('cwd')(e.target.value);
          }}
        />
      </Field>
      <Field
        label="Pre-prompt"
        hint={
          <>
            Sent in front of the first message. <code>{'{{name}}'}</code>: a value asked at the
            start; <code>{`{{${NOTES_VARIABLE}}}`}</code>: the path of a file kept for the
            conversation, for the agent&apos;s notes.
          </>
        }
      >
        <textarea
          className="folder-input template-prompt"
          data-testid="template-prompt"
          value={draft.prompt}
          rows={5}
          placeholder={`You help fix bug {{issue}}.\nKeep the trail of the analysis in {{${NOTES_VARIABLE}}}…`}
          onChange={(e) => {
            set('prompt')(e.target.value);
          }}
        />
      </Field>
      {variables.length > 0 ? (
        <p className="template-hint" data-testid="template-variables">
          Asked at the start: {variables.join(', ')}
        </p>
      ) : null}
      <div className="folder-error" role="alert" data-testid="template-error">
        {error}
      </div>
      <div className="folder-actions">
        <button type="button" className="btn btn-allow-soft" onClick={onBack}>
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn-allow"
          data-testid="template-save"
          disabled={!valid || (savingAt !== null && answered === null)}
        >
          Save
        </button>
      </div>
    </form>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="template-field">
      <span className="template-label">{label}</span>
      {children}
      {hint ? <span className="template-hint">{hint}</span> : null}
    </label>
  );
}
