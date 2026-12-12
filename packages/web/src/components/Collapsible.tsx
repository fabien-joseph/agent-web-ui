import type { ReactNode } from 'react';

/** Animated expand/collapse; collapsed content stays mounted but inert and hidden. */
export function Collapsible({
  open,
  id,
  children,
}: {
  open: boolean;
  id?: string;
  children: ReactNode;
}) {
  return (
    <div id={id} className={`collapsible${open ? ' open' : ''}`} inert={!open}>
      <div className="collapsible-inner">{children}</div>
    </div>
  );
}
