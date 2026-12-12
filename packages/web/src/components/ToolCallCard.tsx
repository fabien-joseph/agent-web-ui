import type { ToolCallContent } from '@agent-web-ui/shared';
import type { ReactNode } from 'react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Collapsible } from './Collapsible.tsx';
import { Tooltip } from './Tooltip.tsx';
import {
  ChevronIcon,
  CheckIcon,
  CrossIcon,
  DotIcon,
  EditIcon,
  FileIcon,
  GlobeIcon,
  MinusIcon,
  MoveIcon,
  SearchIcon,
  SpinnerIcon,
  TerminalIcon,
  ThinkIcon,
  TrashIcon,
} from './icons.tsx';

export interface ToolCallView {
  title?: string;
  kind?: string;
  status?: string;
  content?: ToolCallContent[];
  locations?: string[];
  command?: string;
}

/** Splits file content into lines, ignoring the final newline. */
function toLines(text: string | null): string[] {
  if (text === null || text === '') return [];
  return text.replace(/\r?\n$/, '').split(/\r?\n/);
}

export function DiffView({ oldText, newText }: { oldText: string | null; newText: string }) {
  const lines = [...toLines(oldText).map((l) => `-${l}`), ...toLines(newText).map((l) => `+${l}`)];
  if (lines.length === 0) {
    return <div className="diff-empty">Empty file</div>;
  }
  return (
    <pre className="diff">
      {lines.map((line, i) => (
        <span key={i} className={line.startsWith('-') ? 'diff-del' : 'diff-add'}>
          {line + '\n'}
        </span>
      ))}
    </pre>
  );
}

/** `locations` already shown by the card: diff paths among them are not repeated. */
export function ToolContent({
  content,
  locations = [],
}: {
  content: ToolCallContent[];
  locations?: readonly string[];
}) {
  return (
    <>
      {content.map((c, i) =>
        c.type === 'text' ? (
          <pre key={i} className="tool-text">
            {c.text}
          </pre>
        ) : (
          <div key={i} className="tool-diff">
            {locations.includes(c.path) ? null : <div className="tool-path">{c.path}</div>}
            <DiffView oldText={c.oldText} newText={c.newText} />
          </div>
        ),
      )}
    </>
  );
}

export function KindIcon({ kind }: { kind: string | undefined }) {
  switch (kind) {
    case 'read':
      return <FileIcon />;
    case 'edit':
      return <EditIcon />;
    case 'delete':
      return <TrashIcon />;
    case 'move':
      return <MoveIcon />;
    case 'search':
      return <SearchIcon />;
    case 'execute':
      return <TerminalIcon />;
    case 'think':
      return <ThinkIcon />;
    case 'fetch':
      return <GlobeIcon />;
    default:
      return <DotIcon />;
  }
}

const STATUS_LABELS: Record<string, string> = {
  pending: 'pending',
  in_progress: 'running',
  completed: 'done',
  failed: 'failed',
};

function StatusIcon({ status }: { status: string | undefined }): ReactNode {
  switch (status) {
    case 'pending':
    case 'in_progress':
      return <SpinnerIcon size={14} />;
    case 'completed':
      return <CheckIcon size={14} />;
    case 'failed':
      return <CrossIcon size={14} />;
    default:
      return <MinusIcon size={14} />;
  }
}

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)|[@-Z\\-_])/g;
const EXIT_MARKER =
  /\r?\n?<(?:shellId: \S+ (?:completed|failed|exited)[^>]*?exit code|exited with code) (-?\d+)>\s*$/;

/** Shell output without escape codes and without the trailing exit-code marker. */
function parseCommandOutput(raw: string): { output: string; exitCode: string | undefined } {
  const text = raw.replace(ANSI, '');
  const match = EXIT_MARKER.exec(text);
  if (!match) return { output: text, exitCode: undefined };
  return { output: text.slice(0, match.index), exitCode: match[1] };
}

function CommandOutput({ text }: { text: string }) {
  const ref = useRef<HTMLPreElement>(null);
  const pinned = useRef(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [text]);
  return (
    <pre
      ref={ref}
      className="tool-text command-output"
      data-testid="command-output"
      tabIndex={0}
      onScroll={(e) => {
        const el = e.currentTarget;
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
      }}
    >
      {text}
    </pre>
  );
}

/** A command running longer than this opens to show its output live. */
export const LIVE_OUTPUT_DELAY_MS = 1000;

export function ToolCallCard({
  toolCall,
  interrupted,
}: {
  toolCall: ToolCallView;
  interrupted?: string | undefined;
}) {
  const { kind, locations = [], content = [] } = toolCall;
  const status = interrupted
    ? interrupted === 'cancelled'
      ? 'cancelled'
      : 'interrupted'
    : toolCall.status;
  const isExecute = kind === 'execute';
  const { output, exitCode } = parseCommandOutput(
    content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('\n'),
  );
  const hasOutput = isExecute && output.trim() !== '';
  const running =
    !interrupted && (toolCall.status === 'pending' || toolCall.status === 'in_progress');
  // Calls start collapsed: most complete within a second, and opening then
  // closing them made the list flicker. A command still running after
  // LIVE_OUTPUT_DELAY_MS opens to show its output live, and a failed one stays
  // open; the user's own toggle always wins.
  const [manual, setManual] = useState<boolean | null>(null);
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!running || !isExecute) return;
    const timer = setTimeout(() => {
      setLong(true);
    }, LIVE_OUTPUT_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [running, isExecute]);
  const auto = hasOutput && ((running && long) || toolCall.status === 'failed');
  const open = manual ?? auto;
  const bodyId = useId();
  const expandable = isExecute ? hasOutput : content.length > 0;
  const commandLine = isExecute ? toolCall.command : undefined;
  const titleSpan = (
    <span className={`tool-title${isExecute ? ' mono' : ''}`}>{commandLine ?? toolCall.title}</span>
  );
  const header = (
    <>
      <Tooltip content={kind}>
        <span className="tool-kind-icon">
          <KindIcon kind={kind} />
        </span>
      </Tooltip>
      {commandLine ? <Tooltip content={commandLine}>{titleSpan}</Tooltip> : titleSpan}
      {locations.length > 0 ? (
        <Tooltip content={locations.join(', ')}>
          <span className="tool-locations">{locations.join(', ')}</span>
        </Tooltip>
      ) : null}
      {exitCode !== undefined ? (
        <span
          className={`exit-code${exitCode === '0' ? '' : ' exit-code-error'}`}
          data-testid="exit-code"
        >
          exit code {exitCode}
        </span>
      ) : null}
      {status ? (
        <span className={`tool-status tool-status-${status}`}>
          <StatusIcon status={status} />
          <span className={`badge badge-${status}`}>{STATUS_LABELS[status] ?? status}</span>
        </span>
      ) : null}
      {expandable ? <ChevronIcon className="chevron" size={14} /> : null}
    </>
  );
  return (
    <div className="item tool-call" data-testid="tool-call" data-status={status}>
      {expandable ? (
        <button
          type="button"
          className="tool-header"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => {
            setManual(!open);
          }}
        >
          {header}
        </button>
      ) : (
        <div className="tool-header">{header}</div>
      )}
      {expandable ? (
        <Collapsible open={open} id={bodyId}>
          <div className="tool-body">
            {isExecute ? (
              <CommandOutput text={output} />
            ) : (
              <ToolContent content={content} locations={locations} />
            )}
          </div>
        </Collapsible>
      ) : null}
    </div>
  );
}
