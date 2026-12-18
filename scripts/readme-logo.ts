// Writes the README's animated logo (docs/logo-dark.svg, docs/logo-light.svg)
// from the app's own logo (packages/web/src/logo.ts). GitHub runs no script:
// the frames are computed here and played by SVG animation (SMIL), forth then
// back, so the loop has no jump. Run: node scripts/readme-logo.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { logoGlow, logoStrands, STILL_TIME } from '../packages/web/src/logo.ts';

const SIZE = 120;
/** Frames one way; the animation plays them forth then back. */
const FRAMES = 24;
/** Seconds of the logo's own time, one way. */
const SPAN = 9;
const POINTS = 48;

const round = (d: string) => d.replace(/(\d+\.\d)\d/g, '$1');

function svg(theme: 'dark' | 'light'): string {
  const frames = Array.from({ length: FRAMES }, (_, k) =>
    logoStrands(SIZE, STILL_TIME + (SPAN * k) / (FRAMES - 1), POINTS),
  );
  const first = frames[0] ?? [];
  const glow = logoGlow(SIZE);
  const paths = first.map((strand, j) => {
    const forth = frames.map((f) => round(f[j]?.d ?? ''));
    const values = [...forth, ...forth.slice(0, -1).reverse()].join(';');
    const color = theme === 'dark' ? strand.dark : strand.light;
    return (
      `<path d="${round(strand.d)}" fill="none" stroke="${color}" stroke-width="${strand.width.toFixed(2)}" ` +
      `stroke-linejoin="round" opacity="${strand.opacity.toFixed(2)}">` +
      `<animate attributeName="d" dur="${String(SPAN * 2)}s" repeatCount="indefinite" values="${values}"/></path>`
    );
  });
  const filter =
    theme === 'dark'
      ? `<defs><filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${(glow.radius / 2).toFixed(2)}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`
      : '';
  const group =
    theme === 'dark' ? `<g filter="url(#glow)">${paths.join('')}</g>` : `<g>${paths.join('')}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${String(SIZE)}" height="${String(SIZE)}" viewBox="0 0 100 100" role="img" aria-label="Omniscient logo">${filter}${group}</svg>\n`;
}

mkdirSync('docs', { recursive: true });
for (const theme of ['dark', 'light'] as const) {
  const text = svg(theme);
  writeFileSync(`docs/logo-${theme}.svg`, text);
  console.log(`docs/logo-${theme}.svg: ${String(Math.round(text.length / 1024))} KB`);
}
