import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { readRecentFolders } from '../chat/recentFolders.ts';
import type { DirectoryListing } from '../chat/state.ts';
import { FolderIcon } from './icons.tsx';

const DEBOUNCE_MS = 120;

interface FolderPickerProps {
  /** The folder the input starts with (the shown conversation's), if any. */
  initialPath: string;
  /** Answers received so far, keyed by the requested path. */
  directories: Record<string, DirectoryListing>;
  /** Error of the latest failed start (`n` increases with each one). */
  error: { n: number; text: string } | null;
  onList: (path: string, hidden: boolean) => void;
  onStart: (path: string) => void;
  onCancel: () => void;
}

interface Row {
  kind: 'dir' | 'recent';
  /** Full input value this row completes to. */
  value: string;
  label: string;
}

const withSlash = (path: string): string => (path === '' || path.endsWith('/') ? path : `${path}/`);

function trimSlash(path: string): string {
  const trimmed = path.trim();
  return trimmed.length > 1 ? trimmed.replace(/\/+$/, '') || '/' : trimmed;
}

/** Modal to pick the folder a new conversation starts in, with path completion. */
export function FolderPicker({
  initialPath,
  directories,
  error,
  onList,
  onStart,
  onCancel,
}: FolderPickerProps) {
  const uid = useId();
  const initial = withSlash(initialPath);
  const [value, setValue] = useState(initial);
  const [active, setActive] = useState(-1);
  const [starting, setStarting] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // What this picker asked for: path -> whether hidden folders were included.
  const [sent, setSent] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [baseline, setBaseline] = useState(error?.n ?? 0);
  const recent = useMemo(() => readRecentFolders(), []);

  const slash = value.lastIndexOf('/');
  const parent = slash >= 0 ? value.slice(0, slash + 1) : '';
  const partial = value.slice(slash + 1);
  const wantHidden = partial.startsWith('.');

  // Ask for the parent's children (debounced; answers are reused while typing).
  useEffect(() => {
    const known = sent.get(parent);
    if (known === true || known === wantHidden) return;
    const timer = setTimeout(() => {
      setSent((m) => new Map(m).set(parent, wantHidden));
      onList(parent, wantHidden);
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [parent, wantHidden, onList, sent]);

  // Focus the input; give focus back to whatever opened the dialog on close.
  useEffect(() => {
    const opener = document.activeElement;
    input.current?.focus();
    input.current?.setSelectionRange(initial.length, initial.length);
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const answer = sent.has(parent) ? directories[parent] : undefined;
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    if (answer?.error === undefined && answer) {
      const base = parent === '' ? withSlash(answer.path) : parent;
      const needle = partial.toLowerCase();
      for (const name of answer.entries) {
        if (!name.toLowerCase().startsWith(needle)) continue;
        if (name.startsWith('.') && !partial.startsWith('.')) continue;
        out.push({ kind: 'dir', value: `${base}${name}/`, label: name });
      }
    }
    if (value === initial || value === '') {
      for (const path of recent) out.push({ kind: 'recent', value: withSlash(path), label: path });
    }
    return out;
  }, [answer, parent, partial, value, initial, recent]);

  const activeId = (i: number) => `${uid}-row-${String(i)}`;
  const current = active >= 0 && active < rows.length ? active : -1;

  useEffect(() => {
    const row =
      current >= 0 ? list.current?.querySelector<HTMLElement>(`[id="${activeId(current)}"]`) : null;
    const pop = list.current;
    if (!pop || !row) return;
    if (row.offsetTop < pop.scrollTop) pop.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > pop.scrollTop + pop.clientHeight) {
      pop.scrollTop = row.offsetTop + row.offsetHeight - pop.clientHeight;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  const complete = (row: Row) => {
    setValue(row.value);
    setActive(-1);
    input.current?.focus();
  };
  const start = () => {
    const path = trimSlash(value);
    if (path === '') return;
    setBaseline(error?.n ?? 0);
    setStarting(true);
    onStart(path);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        onCancel();
        break;
      case 'ArrowDown':
        if (rows.length === 0) break;
        e.preventDefault();
        setActive((a) => Math.min(rows.length - 1, a + 1));
        break;
      case 'ArrowUp':
        if (rows.length === 0) break;
        e.preventDefault();
        setActive((a) => Math.max(0, a - 1));
        break;
      case 'Tab': {
        if (e.target !== input.current || e.shiftKey) break;
        const row = rows[current >= 0 ? current : 0];
        if (!row) break;
        e.preventDefault();
        complete(row);
        break;
      }
      case 'Enter':
        if (e.target instanceof HTMLButtonElement) break;
        e.preventDefault();
        start();
        break;
    }
  };

  const shownError =
    answer?.error ?? (starting && error && error.n > baseline ? error.text : undefined);
  const title = `${uid}-title`;
  const hasDirs = rows.some((r) => r.kind === 'dir');
  const firstRecent = rows.findIndex((r) => r.kind === 'recent');

  return createPortal(
    <div
      className="folder-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="folder-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        data-testid="folder-picker"
        onKeyDown={onKeyDown}
      >
        <h2 id={title} className="folder-title">
          Start a conversation in…
        </h2>
        <input
          ref={input}
          className="folder-input"
          data-testid="folder-input"
          aria-label="Folder"
          aria-controls={`${uid}-list`}
          aria-activedescendant={current >= 0 ? activeId(current) : undefined}
          aria-invalid={shownError !== undefined}
          spellCheck={false}
          autoComplete="off"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setActive(-1);
            setStarting(false);
          }}
        />
        <div className="folder-error" role="alert" data-testid="folder-error">
          {shownError}
        </div>
        <div
          className="folder-list"
          id={`${uid}-list`}
          role="listbox"
          aria-label="Folders"
          ref={list}
        >
          {rows.map((row, i) => (
            <div key={`${row.kind}:${row.value}`}>
              {i === firstRecent ? (
                <div className="folder-section" role="presentation">
                  Recent
                </div>
              ) : null}
              <div
                id={activeId(i)}
                role="option"
                aria-selected={i === current}
                className={`folder-row${i === current ? ' is-active' : ''}`}
                data-testid={row.kind === 'dir' ? 'folder-option' : 'folder-recent'}
                onMouseMove={() => {
                  if (i !== current) setActive(i);
                }}
                onClick={() => {
                  complete(row);
                }}
              >
                <FolderIcon size={14} />
                <span className="folder-name">{row.label}</span>
              </div>
            </div>
          ))}
          {!hasDirs && answer && answer.error === undefined && firstRecent === -1 ? (
            <div className="folder-empty">No matching folders</div>
          ) : null}
        </div>
        <div className="folder-actions">
          <button type="button" className="btn btn-allow-soft" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-allow"
            data-testid="folder-start"
            disabled={trimSlash(value) === ''}
            onClick={start}
          >
            Start
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
