import {
  answerError,
  describeAnswer,
  fieldLabel,
  quickChoices,
  type AnswerValue,
  type QuestionAnswer,
  type QuestionField,
  type QuestionRequest,
  type QuestionStatus,
} from '@omniscient/shared';
import { useId, useState, type SyntheticEvent } from 'react';
import { Markdown } from './Markdown.tsx';
import { CheckIcon, QuestionIcon } from './icons.tsx';

interface QuestionCardProps {
  requestId: string;
  request: QuestionRequest;
  status: QuestionStatus;
  answer: QuestionAnswer | null;
  onAnswer: (requestId: string, answer: QuestionAnswer) => void;
}

/** What the inputs hold: numbers stay text while typed. */
type Draft = Record<string, AnswerValue | undefined>;
/** "Other" on a choice field: picked (or checked), and what the user wrote. */
interface Other {
  on: boolean;
  text: string;
}
type Others = Record<string, Other | undefined>;
const NO_OTHER: Other = { on: false, text: '' };

function initialDraft(fields: readonly QuestionField[]): Draft {
  const draft: Draft = {};
  for (const field of fields) {
    if (field.kind === 'number') {
      draft[field.name] = field.default === undefined ? '' : String(field.default);
    } else if (field.kind === 'multi') {
      draft[field.name] = field.default ?? [];
    } else {
      draft[field.name] = field.default;
    }
  }
  return draft;
}

/** The first choice field whose "Other" is picked but empty, if any. */
function emptyOther(fields: readonly QuestionField[], others: Others): QuestionField | undefined {
  return fields.find((f) => {
    const other = others[f.name];
    return other?.on === true && other.text.trim() === '';
  });
}

/** The values to send: empty ones left out, numbers parsed, "Other" answers put in. */
function toValues(
  fields: readonly QuestionField[],
  draft: Draft,
  others: Others,
): Record<string, AnswerValue> {
  const values: Record<string, AnswerValue> = {};
  for (const field of fields) {
    const other = others[field.name];
    const free = other?.on === true ? other.text.trim() : '';
    if (field.kind === 'choice' && other?.on === true) {
      if (free !== '') values[field.name] = free;
      continue;
    }
    if (field.kind === 'multi' && free !== '') {
      const list = Array.isArray(draft[field.name]) ? (draft[field.name] as string[]) : [];
      values[field.name] = [...list, free];
      continue;
    }
    const value = draft[field.name];
    if (value === undefined || value === '') continue;
    if (field.kind === 'number') {
      const n = Number(value);
      values[field.name] = typeof value === 'string' && value.trim() !== '' ? n : NaN;
    } else if (field.kind === 'multi' && Array.isArray(value) && value.length === 0) {
      continue;
    } else {
      values[field.name] = value;
    }
  }
  return values;
}

/**
 * A question of the agent as a form, in the chat and in the side panel. A
 * single choice (or yes/no) is answered with one click; anything else with
 * Send. Choice fields also take a free answer, "Other" (Fabien). Skip
 * declines. Never answered on the user's behalf.
 */
export function QuestionCard({ requestId, request, status, answer, onAnswer }: QuestionCardProps) {
  const uid = useId();
  const [draft, setDraft] = useState<Draft>(() => initialDraft(request.fields));
  const [others, setOthers] = useState<Others>({});
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const quick = quickChoices(request);
  const quickField = request.fields.find((f) => f.name === quick?.field);
  const quickLabel = quickField ? fieldLabel(quickField) : 'Choices';
  const pending = status === 'pending';
  const busy = pending && sent;

  const send = (values: Record<string, AnswerValue>) => {
    const problem = answerError(request, values);
    if (problem !== null) {
      setError(problem);
      return;
    }
    setError(null);
    setSent(true);
    onAnswer(requestId, { action: 'accept', values });
  };
  const submit = (e: SyntheticEvent) => {
    e.preventDefault();
    if (busy) return;
    const empty = emptyOther(request.fields, others);
    if (empty) {
      setError(`${fieldLabel(empty)}: write your answer next to Other`);
      return;
    }
    send(toValues(request.fields, draft, others));
  };
  const setOther = (name: string, other: Other) => {
    setOthers({ ...others, [name]: other });
    setError(null);
  };
  /** The quick question's "Other" is open: its text and Send show. */
  const quickOther = quick ? (others[quick.field]?.on ?? false) : false;
  const set = (name: string, value: AnswerValue | undefined) => {
    setDraft({ ...draft, [name]: value });
    setError(null);
  };

  return (
    <div
      className={`item question-card question-${status}`}
      data-request-id={requestId}
      data-testid="question-card"
    >
      <div className="question-head">
        <QuestionIcon size={15} />
        <span className="question-kind">{request.title ?? 'Question'}</span>
        {status === 'answered' || status === 'declined' ? (
          <span className="question-state" data-testid="question-state">
            <CheckIcon size={12} />
            {status === 'declined' ? 'Skipped' : 'Answered'}
          </span>
        ) : status === 'dismissed' ? (
          <span className="question-state" data-testid="question-state">
            No longer asked
          </span>
        ) : null}
      </div>
      <div className="question-message">
        <Markdown>{request.message}</Markdown>
      </div>
      {!pending ? (
        answer !== null ? (
          <p className="question-answer" data-testid="question-answer">
            {describeAnswer(request, answer)}
          </p>
        ) : null
      ) : (
        <form
          className="question-form"
          onSubmit={submit}
          noValidate
          aria-describedby={`${uid}-error`}
        >
          {quick ? (
            <div className="question-choices" role="group" aria-label={quickLabel}>
              {quick.options.map((option) => (
                <button
                  key={String(option.value)}
                  type="button"
                  className="btn btn-sm btn-allow-soft question-choice"
                  data-testid="question-choice"
                  disabled={busy}
                  onClick={() => {
                    send({ [quick.field]: option.value });
                  }}
                >
                  {option.label}
                </button>
              ))}
              {quick.other ? (
                <button
                  type="button"
                  className="btn btn-sm btn-allow-soft question-choice"
                  data-testid="question-other"
                  aria-pressed={quickOther}
                  disabled={busy}
                  onClick={() => {
                    setOther(quick.field, {
                      on: !quickOther,
                      text: others[quick.field]?.text ?? '',
                    });
                  }}
                >
                  Other…
                </button>
              ) : null}
              {quickOther ? (
                <OtherInput
                  label={`${quickLabel}: your answer`}
                  value={others[quick.field]?.text ?? ''}
                  disabled={busy}
                  onChange={(text) => {
                    setOther(quick.field, { on: true, text });
                  }}
                />
              ) : null}
            </div>
          ) : (
            request.fields.map((field) => (
              <Field
                key={field.name}
                id={`${uid}-${field.name}`}
                field={field}
                value={draft[field.name]}
                other={others[field.name] ?? NO_OTHER}
                disabled={busy}
                onChange={(value) => {
                  set(field.name, value);
                }}
                onOther={(other) => {
                  setOther(field.name, other);
                }}
              />
            ))
          )}
          <div
            className="question-error"
            id={`${uid}-error`}
            role="alert"
            data-testid="question-error"
          >
            {error}
          </div>
          <div className="question-actions">
            <button
              type="button"
              className="btn btn-sm btn-allow-soft"
              data-testid="question-skip"
              disabled={busy}
              onClick={() => {
                setSent(true);
                onAnswer(requestId, { action: 'decline' });
              }}
            >
              Skip
            </button>
            {quick && !quickOther ? null : (
              <button
                type="submit"
                className="btn btn-sm btn-allow"
                data-testid="question-send"
                disabled={busy}
              >
                Send
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

/** The free answer of "Other". */
function OtherInput({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (text: string) => void;
}) {
  return (
    <input
      className="question-input question-other-input"
      data-testid="question-other-input"
      aria-label={label}
      placeholder="Your answer"
      autoComplete="off"
      autoFocus
      maxLength={1000}
      disabled={disabled}
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
      }}
    />
  );
}

function Field({
  id,
  field,
  value,
  other,
  disabled,
  onChange,
  onOther,
}: {
  id: string;
  field: QuestionField;
  value: AnswerValue | undefined;
  other: Other;
  disabled: boolean;
  onChange: (value: AnswerValue | undefined) => void;
  onOther: (other: Other) => void;
}) {
  const label = (
    <>
      {fieldLabel(field)}
      {field.required ? (
        <span className="question-required" aria-hidden="true">
          {' '}
          *
        </span>
      ) : null}
    </>
  );
  const description = field.description ? (
    <span className="question-description" id={`${id}-description`}>
      {field.description}
    </span>
  ) : null;
  const describedBy = field.description ? `${id}-description` : undefined;

  if (field.kind === 'choice' || field.kind === 'multi' || field.kind === 'boolean') {
    const options =
      field.kind === 'boolean'
        ? [
            { value: 'true', label: 'Yes' },
            { value: 'false', label: 'No' },
          ]
        : field.options;
    const multi = field.kind === 'multi';
    const isChecked = (option: string) =>
      multi
        ? Array.isArray(value) && value.includes(option)
        : field.kind === 'boolean'
          ? value !== undefined && String(value) === option
          : !other.on && value === option;
    const canOther = field.kind !== 'boolean';
    return (
      <fieldset
        className="question-field"
        aria-describedby={describedBy}
        data-testid="question-field"
      >
        <legend className="question-label">{label}</legend>
        {description}
        <div className="question-options">
          {options.map((option) => (
            <label key={option.value} className="question-option">
              <input
                type={multi ? 'checkbox' : 'radio'}
                name={id}
                value={option.value}
                checked={isChecked(option.value)}
                disabled={disabled}
                onChange={(e) => {
                  if (multi) {
                    const list = Array.isArray(value) ? value : [];
                    onChange(
                      e.target.checked
                        ? [...list, option.value]
                        : list.filter((v) => v !== option.value),
                    );
                  } else if (field.kind === 'boolean') {
                    onChange(option.value === 'true');
                  } else {
                    onChange(option.value);
                    if (other.on) onOther({ ...other, on: false });
                  }
                }}
              />
              <span>{option.label}</span>
            </label>
          ))}
          {canOther ? (
            <label className="question-option">
              <input
                type={multi ? 'checkbox' : 'radio'}
                name={id}
                value=""
                data-testid="question-other-option"
                checked={other.on}
                disabled={disabled}
                onChange={(e) => {
                  onOther({ ...other, on: multi ? e.target.checked : true });
                }}
              />
              <span>Other</span>
            </label>
          ) : null}
        </div>
        {canOther && other.on ? (
          <OtherInput
            label={`${fieldLabel(field)}: your answer`}
            value={other.text}
            disabled={disabled}
            onChange={(text) => {
              onOther({ on: true, text });
            }}
          />
        ) : null}
      </fieldset>
    );
  }
  return (
    <div className="question-field" data-testid="question-field">
      <label className="question-label" htmlFor={id}>
        {label}
      </label>
      {description}
      <input
        id={id}
        className="question-input"
        type={field.kind === 'number' ? 'number' : 'text'}
        inputMode={field.kind === 'number' ? (field.integer ? 'numeric' : 'decimal') : undefined}
        step={field.kind === 'number' ? (field.integer ? 1 : 'any') : undefined}
        min={field.kind === 'number' ? field.minimum : undefined}
        max={field.kind === 'number' ? field.maximum : undefined}
        maxLength={field.kind === 'text' ? field.maxLength : undefined}
        required={field.required}
        aria-describedby={describedBy}
        autoComplete="off"
        disabled={disabled}
        value={typeof value === 'string' || typeof value === 'number' ? String(value) : ''}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </div>
  );
}
