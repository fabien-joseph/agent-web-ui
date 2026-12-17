import { useState } from 'react';

const PANEL_STORAGE_KEY = 'agent-web-ui.alerts-panel';
const WIDE_QUERY = '(min-width: 900px)';

/** Same breakpoint as the conversations sidebar: below it, panels cover the chat. */
export function isWideScreen(): boolean {
  return typeof window.matchMedia === 'function' ? window.matchMedia(WIDE_QUERY).matches : true;
}

function readPanelOpen(): boolean {
  try {
    return localStorage.getItem(PANEL_STORAGE_KEY) === 'open';
  } catch {
    return false;
  }
}

function storePanelOpen(open: boolean): void {
  try {
    localStorage.setItem(PANEL_STORAGE_KEY, open ? 'open' : 'closed');
  } catch {
    // the choice just won't be remembered
  }
}

/** Whether the panel is open, remembered across reloads (closed by default). */
export function usePanelOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpenState] = useState(readPanelOpen);
  const setOpen = (value: boolean) => {
    setOpenState(value);
    storePanelOpen(value);
  };
  return [open, setOpen];
}
