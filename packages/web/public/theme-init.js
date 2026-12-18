/* global localStorage, sessionStorage, document */
// Runs before the first paint. A separate file, not an inline script: the
// Content-Security-Policy allows scripts from this origin only.

// The app was named agent-web-ui before Omniscient (2026-12-18): its saved
// preferences (theme, panel widths, sent messages…) and the conversation a
// tab shows move to the new keys, once.
for (const storage of [localStorage, sessionStorage]) {
  try {
    for (const key of Object.keys(storage)) {
      if (!key.startsWith('agent-web-ui.')) continue;
      const renamed = `omniscient.${key.slice('agent-web-ui.'.length)}`;
      const value = storage.getItem(key);
      if (storage.getItem(renamed) === null && value !== null) storage.setItem(renamed, value);
      storage.removeItem(key);
    }
  } catch {
    // Storage unavailable: nothing to move.
  }
}

// Applies the stored theme (see src/theme.ts).
try {
  const theme = localStorage.getItem('omniscient.theme');
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.setAttribute('data-theme', theme);
  }
} catch {
  // Storage unavailable: the system theme applies.
}
