import type { ToolCallContent } from '@agent-web-ui/shared';
import type { ReactNode } from 'react';
import { useId, useState } from 'react';
import { Collapsible } from './Collapsible.tsx';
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

/** Active and failed calls show their content; the rest is collapsed. */
function isExpandedByDefault(status: string | undefined, hasPermission: boolean): boolean {
  if (hasPermission) return false; // the permission card shows the same content
  return status === 'pending' || status === 'in_progress' || status === 'failed';
}

export function ToolCallCard({
  toolCall,
  interrupted,
  hasPermission = false,
}: {
  toolCall: ToolCallView;
  interrupted?: string | undefined;
  /** A permission request for this call is in the conversation. */
  hasPermission?: boolean;
}) {
  const { kind, locations = [], content = [] } = toolCall;
  const status = interrupted
    ? interrupted === 'cancelled'
      ? 'cancelled'
      : 'interrupted'
    : toolCall.status;
  const [override, setOverride] = useState<boolean | null>(null);
  const open = override ?? isExpandedByDefault(status, hasPermission);
  const bodyId = useId();
  const expandable = content.length > 0;
  const header = (
    <>
      <span className="tool-kind-icon" title={kind}>
        <KindIcon kind={kind} />
      </span>
      <span className={`tool-title${kind === 'execute' ? ' mono' : ''}`}>{toolCall.title}</span>
      {locations.length > 0 ? (
        <span className="tool-locations" title={locations.join(', ')}>
          {locations.join(', ')}
        </span>
      ) : null}
      {status ? (
        <span className={`tool-status tool-status-${status}`}>
          <StatusIcon status={status} />
          <span className={`badge badge-${status}`}>{status}</span>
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
            setOverride(!open);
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
            <ToolContent content={content} locations={locations} />
          </div>
        </Collapsible>
      ) : null}
    </div>
  );
}
