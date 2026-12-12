import type { Usage } from '@agent-web-ui/shared';
import { formatUsage, usageLevel, usagePercent, usageTitle } from '../format.ts';
import { Tooltip } from './Tooltip.tsx';

const RADIUS = 7;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Context-window usage: a progress ring and a short summary. Hidden without data. */
export function UsageIndicator({ usage }: { usage: Usage | null }) {
  if (usage === null) return null;
  const percent = usagePercent(usage);
  return (
    <Tooltip content={usageTitle(usage)}>
      <span className={`usage usage-${usageLevel(percent)}`} data-testid="usage">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
          <circle className="usage-track" cx="9" cy="9" r={RADIUS} />
          <circle
            className="usage-value"
            cx="9"
            cy="9"
            r={RADIUS}
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - percent / 100)}
            transform="rotate(-90 9 9)"
          />
        </svg>
        <span className="usage-text">{formatUsage(usage)}</span>
      </span>
    </Tooltip>
  );
}
