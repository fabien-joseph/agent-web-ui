import type { Usage } from '@agent-web-ui/shared';
import { usageLevel, usagePercent, usageTitle } from '../format.ts';
import { Tooltip } from './Tooltip.tsx';

/**
 * Context-window usage of the conversation: a small bar that fills, the
 * numbers in its tooltip. Hidden without data. (The account's usage is the
 * ring at the bottom left.)
 */
export function UsageIndicator({ usage }: { usage: Usage | null }) {
  if (usage === null) return null;
  const percent = usagePercent(usage);
  const title = `Context: ${usageTitle(usage)}`;
  return (
    <Tooltip content={title}>
      <span
        className={`usage usage-${usageLevel(percent)}`}
        data-testid="usage"
        role="meter"
        aria-label="Context usage"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={title}
        tabIndex={0}
      >
        <span className="usage-bar" aria-hidden="true">
          <span className="usage-bar-fill" style={{ width: `${String(percent)}%` }} />
        </span>
      </span>
    </Tooltip>
  );
}
