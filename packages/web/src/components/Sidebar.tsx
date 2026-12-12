import type { ConversationSummary } from '@agent-web-ui/shared';
import { useEffect, useState } from 'react';
import { formatRelativeTime, MINUTE } from '../format.ts';
import { CloseIcon, FolderIcon, PenIcon, SidebarIcon } from './icons.tsx';
import { Tooltip } from './Tooltip.tsx';

const SIDEBAR_STORAGE_KEY = 'agent-web-ui.sidebar';
const WIDE_QUERY = '(min-width: 900px)';

function isWide(): boolean {
  return typeof window.matchMedia === 'function' ? window.matchMedia(WIDE_QUERY).matches : true;
}

function readInitialOpen(): boolean {
  try {
    const stored = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (stored === 'open') return true;
    if (stored === 'closed') return false;
  } catch {
    // storage unavailable: use the default
  }
  return isWide();
}

function storeOpen(open: boolean): void {
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, open ? 'open' : 'closed');
  } catch {
    // the choice just won't be remembered
  }
}

function folderName(cwd: string): string {
  const trimmed = cwd.replace(/\/+$/, '');
  return trimmed.slice(trimmed.lastIndexOf('/') + 1) || '/';
}

interface SidebarProps {
  conversations: ConversationSummary[];
  currentId: string | null;
  disabled?: boolean;
  onNew: () => void;
  onNewInFolder: () => void;
  onOpen: (id: string) => void;
  onClose: (id: string) => void;
}

export function Sidebar({
  conversations,
  currentId,
  disabled = false,
  onNew,
  onNewInFolder,
  onOpen,
  onClose,
}: SidebarProps) {
  const [open, setOpenState] = useState(readInitialOpen);
  const [now, setNow] = useState(() => Date.now());
  const setOpen = (value: boolean) => {
    setOpenState(value);
    storeOpen(value);
  };
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, MINUTE);
    return () => {
      clearInterval(timer);
    };
  }, []);
  // Narrow screens: the open sidebar is an overlay, so choosing something closes it.
  const closeIfOverlay = () => {
    if (!isWide()) setOpen(false);
  };

  const requestClose = (conversation: ConversationSummary) => {
    if (
      conversation.state !== 'idle' &&
      !window.confirm('Close this conversation? Its current turn will be stopped.')
    ) {
      return;
    }
    onClose(conversation.id);
  };

  return (
    <>
      {open ? null : (
        <div className="sidebar-reveal">
          <Tooltip content="Show sidebar">
            <button
              type="button"
              className="icon-btn"
              aria-label="Show sidebar"
              data-testid="show-sidebar"
              onClick={() => {
                setOpen(true);
              }}
            >
              <SidebarIcon size={16} />
            </button>
          </Tooltip>
        </div>
      )}
      <div
        className="sidebar-backdrop"
        data-open={open}
        data-testid="sidebar-backdrop"
        onClick={() => {
          setOpen(false);
        }}
      />
      <nav
        className="sidebar"
        aria-label="Conversations"
        data-open={open}
        data-testid="sidebar"
        inert={!open}
      >
        <div className="sidebar-inner">
          <div className="sidebar-top">
            <button
              type="button"
              className="sidebar-new"
              data-testid="sidebar-new-conversation"
              disabled={disabled}
              onClick={() => {
                onNew();
                closeIfOverlay();
              }}
            >
              <PenIcon size={14} />
              <span>New conversation</span>
            </button>
            <Tooltip content="New conversation in a folder…">
              <button
                type="button"
                className="icon-btn"
                aria-label="New conversation in a folder…"
                data-testid="new-in-folder"
                disabled={disabled}
                onClick={() => {
                  onNewInFolder();
                  closeIfOverlay();
                }}
              >
                <FolderIcon size={16} />
              </button>
            </Tooltip>
            <Tooltip content="Hide sidebar">
              <button
                type="button"
                className="icon-btn"
                aria-label="Hide sidebar"
                data-testid="hide-sidebar"
                onClick={() => {
                  setOpen(false);
                }}
              >
                <SidebarIcon size={16} />
              </button>
            </Tooltip>
          </div>
          <ul className="conv-list">
            {conversations.map((conversation) => {
              const current = conversation.id === currentId;
              return (
                <li key={conversation.id} className="conv-row" data-current={current}>
                  <button
                    type="button"
                    className="conv-item"
                    data-testid="conversation-item"
                    aria-current={current ? 'true' : undefined}
                    onClick={() => {
                      if (current) return;
                      onOpen(conversation.id);
                      closeIfOverlay();
                    }}
                  >
                    <span className="conv-text">
                      <span
                        className={
                          conversation.title === null ? 'conv-title untitled' : 'conv-title'
                        }
                      >
                        {conversation.title ?? 'New conversation'}
                      </span>
                      <span className="conv-time">
                        <Tooltip content={conversation.cwd}>
                          <span className="conv-folder" data-testid="conversation-folder">
                            {folderName(conversation.cwd)}
                          </span>
                        </Tooltip>
                        {' · '}
                        {formatRelativeTime(conversation.lastActivity, now)}
                      </span>
                    </span>
                    {conversation.state === 'working' ? (
                      <span
                        className="conv-spinner"
                        data-testid="conversation-working"
                        role="img"
                        aria-label="Working"
                      />
                    ) : conversation.state === 'waiting_permission' ? (
                      <Tooltip content="Waiting for your permission">
                        <span
                          className="conv-waiting"
                          data-testid="conversation-waiting"
                          role="img"
                          aria-label="Waiting for your permission"
                        />
                      </Tooltip>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    className="icon-btn conv-close"
                    aria-label="Close conversation"
                    data-testid="close-conversation"
                    onClick={() => {
                      requestClose(conversation);
                    }}
                  >
                    <CloseIcon size={14} />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
    </>
  );
}
