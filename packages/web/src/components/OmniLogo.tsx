import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { logoGlow, logoStrands, STILL_TIME } from '../logo.ts';

/** About 30 frames a second: smooth enough for slow waves. */
const FRAME_MS = 33;

const reducedMotionQuery = () =>
  typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

/**
 * The Omniscient logo (see logo.ts). `animated`: its waves move, unless the
 * user asked for reduced motion; otherwise it shows one still moment.
 */
export function OmniLogo({
  size,
  animated = false,
  className,
}: {
  size: number;
  animated?: boolean;
  className?: string;
}) {
  const [t, setT] = useState(STILL_TIME);
  const time = useRef(STILL_TIME);
  const [reduced, setReduced] = useState(() => reducedMotionQuery()?.matches ?? false);

  useEffect(() => {
    const query = reducedMotionQuery();
    if (!query) return;
    const onChange = () => {
      setReduced(query.matches);
    };
    query.addEventListener('change', onChange);
    return () => {
      query.removeEventListener('change', onChange);
    };
  }, []);

  useEffect(() => {
    if (!animated || reduced) return;
    let frame = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (last !== null && now - last < FRAME_MS) return;
      time.current += last === null ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;
      setT(time.current);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [animated, reduced]);

  const glow = logoGlow(size);
  const style = {
    '--logo-glow': `${glow.radius.toFixed(2)}px`,
    '--logo-glow-color': glow.color,
  } as CSSProperties;
  return (
    <svg
      className={`omni-logo${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
      data-testid="logo"
      data-animated={animated && !reduced ? 'true' : 'false'}
      style={style}
    >
      {logoStrands(size, t).map((s, j) => (
        <path
          key={j}
          d={s.d}
          fill="none"
          strokeWidth={s.width}
          strokeLinejoin="round"
          opacity={s.opacity}
          style={{ stroke: `light-dark(${s.light}, ${s.dark})` }}
        />
      ))}
    </svg>
  );
}
