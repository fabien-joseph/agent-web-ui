import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { TokenPricing } from '@agent-web-ui/shared';
import type { KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon, ChevronIcon } from './icons.tsx';
import { Tooltip } from './Tooltip.tsx';

export interface SelectOption {
  value: string;
  name: string;
  description?: string | undefined;
  /** Relative cost as reported by the agent, e.g. "3x". */
  cost?: string | undefined;
  /** Token prices in AI credits per million tokens; replaces `cost` when known. */
  pricing?: TokenPricing | undefined;
  disabled?: boolean | undefined;
}

const PRICE_ROWS: [keyof TokenPricing, string][] = [
  ['input', 'Input'],
  ['output', 'Output'],
  ['cacheRead', 'Cache read'],
  ['cacheWrite', 'Cache write'],
];

function formatCredits(value: number): string {
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 3 })} credits`;
}

export interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  /** Accessible name of the trigger. */
  label: string;
  testId?: string;
  disabled?: boolean;
  /** Extra classes on the trigger button. */
  className?: string;
  /** Hint shown when hovering the closed trigger. */
  tooltip?: ReactNode;
}

const GAP = 6;
const MARGIN = 8;
const MAX_HEIGHT = 360;

const firstEnabled = (options: SelectOption[], from: number, step: 1 | -1): number => {
  for (let i = from; i >= 0 && i < options.length; i += step) {
    if (options[i]?.disabled !== true) return i;
  }
  return -1;
};

/** Button-triggered listbox, themed; opens above its trigger when there is room. */
export function Select({
  value,
  options,
  onChange,
  label,
  testId,
  disabled = false,
  className = '',
  tooltip,
}: SelectProps) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const selected = options.findIndex((o) => o.value === value);
  const shown = options[selected]?.name ?? value;
  const activeOption = open ? options[active] : undefined;
  const hasDetail =
    activeOption !== undefined &&
    (activeOption.description !== undefined ||
      activeOption.cost !== undefined ||
      activeOption.pricing !== undefined);
  const optionId = (i: number) => `${uid}-opt-${String(i)}`;
  const detailId = `${uid}-detail`;

  const openList = () => {
    if (disabled) return;
    setActive(
      selected >= 0 && options[selected]?.disabled !== true
        ? selected
        : firstEnabled(options, 0, 1),
    );
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };
  const choose = (i: number) => {
    const option = options[i];
    if (!option || option.disabled === true) return;
    close(true);
    if (option.value !== value) onChange(option.value);
  };

  // Place the popover: above the trigger by default, below when it does not fit.
  useLayoutEffect(() => {
    const pop = list.current;
    const btn = trigger.current;
    if (!open || !pop || !btn) return;
    const rect = btn.getBoundingClientRect();
    const roomAbove = rect.top - GAP - MARGIN;
    const roomBelow = window.innerHeight - rect.bottom - GAP - MARGIN;
    const natural = Math.min(pop.scrollHeight, MAX_HEIGHT);
    const above = natural <= roomAbove || roomAbove >= roomBelow;
    const height = Math.min(natural, MAX_HEIGHT, above ? roomAbove : roomBelow);
    const width = pop.offsetWidth;
    const { style } = pop;
    style.maxHeight = `${String(Math.max(height, 80))}px`;
    style.left = `${String(Math.max(MARGIN, Math.min(rect.left, window.innerWidth - width - MARGIN)))}px`;
    style.top = above ? 'auto' : `${String(rect.bottom + GAP)}px`;
    style.bottom = above ? `${String(window.innerHeight - rect.top + GAP)}px` : 'auto';
    style.transformOrigin = above ? 'bottom left' : 'top left';
    style.visibility = 'visible';
    pop.focus({ preventScroll: true });
  }, [open]);

  // Place the detail panel beside the popover, level with the active row.
  useLayoutEffect(() => {
    const panel = detail.current;
    const pop = list.current;
    if (!panel || !pop || !hasDetail) return;
    const row = pop.querySelector<HTMLElement>(`[id="${optionId(active)}"]`);
    const popRect = pop.getBoundingClientRect();
    const rowRect = row?.getBoundingClientRect() ?? popRect;
    const w = panel.offsetWidth;
    const h = panel.offsetHeight;
    const right = popRect.right + GAP;
    const left = right + w <= window.innerWidth - MARGIN ? right : popRect.left - GAP - w;
    const top = Math.max(MARGIN, Math.min(rowRect.top, window.innerHeight - h - MARGIN));
    panel.style.left = `${String(Math.max(MARGIN, left))}px`;
    panel.style.top = `${String(top)}px`;
    panel.style.visibility = 'visible';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, hasDetail, open]);

  // Keep the keyboard-active row in view.
  useEffect(() => {
    const pop = list.current;
    const row = open ? pop?.querySelector<HTMLElement>(`[id="${optionId(active)}"]`) : null;
    if (!pop || !row) return;
    if (row.offsetTop < pop.scrollTop) pop.scrollTop = row.offsetTop - 4;
    else if (row.offsetTop + row.offsetHeight > pop.scrollTop + pop.clientHeight) {
      pop.scrollTop = row.offsetTop + row.offsetHeight - pop.clientHeight + 4;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, open]);

  // Click outside or resize closes.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const node = e.target as Node;
      if (trigger.current?.contains(node) !== true && list.current?.contains(node) !== true) {
        setOpen(false);
      }
    };
    const onResize = () => {
      setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openList();
    }
  };

  const onListKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActive((a) => {
          const next = firstEnabled(options, a + 1, 1);
          return next === -1 ? a : next;
        });
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActive((a) => {
          const next = firstEnabled(options, a - 1, -1);
          return next === -1 ? a : next;
        });
        break;
      case 'Home':
        e.preventDefault();
        setActive(firstEnabled(options, 0, 1));
        break;
      case 'End':
        e.preventDefault();
        setActive(firstEnabled(options, options.length - 1, -1));
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        choose(active);
        break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        close(true);
        break;
      case 'Tab':
        close(true);
        break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const letter = e.key.toLowerCase();
          const n = options.length;
          for (let step = 1; step <= n; step++) {
            const i = (Math.max(active, 0) + step) % n;
            const o = options[i];
            if (o?.disabled !== true && o?.name.toLowerCase().startsWith(letter) === true) {
              setActive(i);
              break;
            }
          }
        }
    }
  };

  const button = (
    <button
      ref={trigger}
      type="button"
      className={`select-trigger ${className}`.trim()}
      data-testid={testId}
      aria-label={label}
      aria-haspopup="listbox"
      aria-expanded={open}
      disabled={disabled}
      onClick={() => {
        if (open) close(false);
        else openList();
      }}
      onKeyDown={onTriggerKeyDown}
    >
      <span className="select-value">{shown}</span>
      <ChevronIcon className="select-chevron" size={11} />
    </button>
  );

  return (
    <>
      <Tooltip content={open ? null : tooltip}>{button}</Tooltip>
      {open
        ? createPortal(
            <>
              <div
                ref={list}
                className="select-pop"
                role="listbox"
                tabIndex={-1}
                aria-label={label}
                aria-activedescendant={active >= 0 ? optionId(active) : undefined}
                aria-describedby={hasDetail ? detailId : undefined}
                style={{ visibility: 'hidden' }}
                onKeyDown={onListKeyDown}
              >
                {options.map((option, i) => (
                  <div
                    key={option.value}
                    id={optionId(i)}
                    role="option"
                    className={`select-option${i === active ? ' is-active' : ''}${
                      i === selected ? ' is-selected' : ''
                    }`}
                    aria-selected={i === selected}
                    aria-disabled={option.disabled === true ? true : undefined}
                    onMouseMove={() => {
                      if (option.disabled !== true && i !== active) setActive(i);
                    }}
                    onClick={() => {
                      choose(i);
                    }}
                  >
                    <span className="select-check">
                      {i === selected ? <CheckIcon size={13} /> : null}
                    </span>
                    <span className="select-name">{option.name}</span>
                    {option.cost === undefined || option.pricing !== undefined ? null : (
                      <span className="select-cost" aria-hidden="true">
                        {option.cost}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              {hasDetail ? (
                <div
                  ref={detail}
                  id={detailId}
                  className="tooltip select-detail"
                  style={{ visibility: 'hidden' }}
                >
                  <div className="select-detail-name">{activeOption.name}</div>
                  {activeOption.description === undefined ? null : (
                    <p>{activeOption.description}</p>
                  )}
                  {activeOption.pricing === undefined ? null : (
                    <div className="select-detail-prices">
                      <div className="select-detail-prices-title">Cost per 1M tokens</div>
                      <dl>
                        {PRICE_ROWS.map(([key, name]) => {
                          const value = activeOption.pricing?.[key];
                          return value === undefined ? null : (
                            <div key={key}>
                              <dt>{name}</dt>
                              <dd>{formatCredits(value)}</dd>
                            </div>
                          );
                        })}
                      </dl>
                    </div>
                  )}
                  {activeOption.cost === undefined || activeOption.pricing !== undefined ? null : (
                    <>
                      <p className="select-detail-cost">
                        Cost: {activeOption.cost} premium requests per prompt
                      </p>
                      <p className="select-detail-note">
                        Multiplier reported by the agent; per-token prices are not exposed.
                      </p>
                    </>
                  )}
                </div>
              ) : null}
            </>,
            document.body,
          )
        : null}
    </>
  );
}
