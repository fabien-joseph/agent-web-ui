import { useState } from 'react';
import type { ReactNode } from 'react';
import { readTheme, setTheme, THEME_CHOICES } from '../theme.ts';
import type { ThemeChoice } from '../theme.ts';
import { MonitorIcon, MoonIcon, SunIcon } from './icons.tsx';
import { Tooltip } from './Tooltip.tsx';

const LABELS: Record<ThemeChoice, string> = {
  system: 'System theme',
  light: 'Light theme',
  dark: 'Dark theme',
};
const ICONS: Record<ThemeChoice, ReactNode> = {
  system: <MonitorIcon size={14} />,
  light: <SunIcon size={14} />,
  dark: <MoonIcon size={14} />,
};

export function ThemeToggle() {
  const [choice, setChoice] = useState(readTheme);
  return (
    <div className="theme-toggle" role="group" aria-label="Theme">
      {THEME_CHOICES.map((name) => (
        <Tooltip key={name} content={LABELS[name]}>
          <button
            type="button"
            className="theme-btn"
            aria-label={LABELS[name]}
            aria-pressed={choice === name}
            data-testid={`theme-${name}`}
            onClick={() => {
              setTheme(name);
              setChoice(name);
            }}
          >
            {ICONS[name]}
          </button>
        </Tooltip>
      ))}
    </div>
  );
}
