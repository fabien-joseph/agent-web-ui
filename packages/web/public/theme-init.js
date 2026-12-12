/* global localStorage, document */
// Applies the stored theme before the first paint (see src/theme.ts).
// A separate file, not an inline script: the Content-Security-Policy allows
// scripts from this origin only.
try {
  const theme = localStorage.getItem('agent-web-ui.theme');
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.setAttribute('data-theme', theme);
  }
} catch {
  // Storage unavailable: the system theme applies.
}
