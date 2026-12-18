import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { readTheme, setTheme, THEME_CHOICES } from '../theme.ts';
import type { ThemeChoice } from '../theme.ts';
import { CheckIcon, MonitorIcon, MoonIcon, SunIcon } from './icons.tsx';
import { Popover } from './Popover.tsx';
import { Tooltip } from './Tooltip.tsx';

const LABELS: Record<ThemeChoice, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};
const ICONS: Record<ThemeChoice, ReactNode> = {
  system: <MonitorIcon size={14} />,
  light: <SunIcon size={14} />,
  dark: <MoonIcon size={14} />,
};

/** One button showing the theme in use; a click opens the choices. */
export function ThemeToggle() {
  const uid = useId();
  const [choice, setChoice] = useState(readTheme);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const close = useCallback(() => {
    setOpen(false);
  }, []);

  // The current choice gets the focus when the menu opens.
  useEffect(() => {
    if (open) items.current[THEME_CHOICES.indexOf(choice)]?.focus();
  }, [open, choice]);

  const pick = (name: ThemeChoice) => {
    setTheme(name);
    setChoice(name);
    setOpen(false);
    trigger.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const at = items.current.indexOf(document.activeElement as HTMLButtonElement);
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = (at + step + THEME_CHOICES.length) % THEME_CHOICES.length;
    items.current[next]?.focus();
  };

  const label = `Theme: ${LABELS[choice]}`;
  const titleId = `${uid}-title`;
  return (
    <>
      <Tooltip content={open ? null : label}>
        <button
          ref={trigger}
          type="button"
          className="icon-btn icon-btn-sm"
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={open}
          data-testid="theme-toggle"
          onClick={() => {
            setOpen(!open);
          }}
        >
          {ICONS[choice]}
        </button>
      </Tooltip>
      {open ? (
        <Popover
          anchor={trigger}
          onClose={close}
          labelledBy={titleId}
          className="theme-menu"
          testId="theme-menu"
          role="menu"
        >
          <div id={titleId} className="theme-menu-title">
            Theme
          </div>
          <div onKeyDown={onKeyDown}>
            {THEME_CHOICES.map((name, i) => (
              <button
                key={name}
                ref={(el) => {
                  items.current[i] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={choice === name}
                className="theme-option"
                data-testid={`theme-${name}`}
                onClick={() => {
                  pick(name);
                }}
              >
                {ICONS[name]}
                <span>{LABELS[name]}</span>
                {choice === name ? <CheckIcon size={13} className="theme-check" /> : null}
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </>
  );
}
