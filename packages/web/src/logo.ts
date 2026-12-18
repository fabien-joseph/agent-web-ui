import { useEffect } from 'react';

/**
 * The Omniscient logo, "Pure" (chosen by Fabien on 2026-12-18 among
 * variants designed on a canvas, then tried in the app): a circle whose
 * outline is bent, here and there, by slow liquid waves, drawn as thin
 * strands, pink to orange to amber, that part where the waves are and meet
 * elsewhere. The waves move; the circle never turns.
 */

/** Color stops from the first strand to the last. */
const DARK = ['#f472b6', '#fb923c', '#fbbf24'];
const LIGHT = ['#db2777', '#ea580c', '#d97706'];
/** Strands drawn at large sizes, their phase step, amplitude and width at 190 px. */
const STRANDS = 6;
const SPREAD = 0.55;
const AMPLITUDE = 6;
const WIDTH = 1.2;
const MIN_AMPLITUDE = 0.35;
const MIN_OPACITY = 0.3;
/** Halo radius at 190 px, dark theme only. */
const GLOW = 2.5;
/** Below this size, two thick strands: thin ones would vanish. */
const SMALL_SIZE = 40;
/** The moment shown when the logo does not move (and in the favicon). */
export const STILL_TIME = 1.7;

const TAU = Math.PI * 2;
const angDist = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const gauss = (th: number, c: number, s: number) => {
  const d = angDist(th, c) / s;
  return Math.exp(-d * d);
};

/**
 * The outline at time t: radius R, bent by three wide zones drifting slowly
 * on the circle; inside them, two low sine waves move with time.
 */
export function outline(t: number, R: number, A: number, ph: number, steps: number): string {
  const zones = [0, 1, 2].map((i) => ({
    c: i * (TAU / 3) + 0.12 * t * (i % 2 ? -1 : 1) + 0.4 * Math.sin(0.3 * t + i),
    s: 0.6 + 0.4 * Math.sin(0.5 * t + i * 2),
    i,
  }));
  let d = '';
  for (let k = 0; k < steps; k++) {
    const th = (k / steps) * TAU;
    let off = 0;
    for (const z of zones) {
      const wave =
        0.6 * Math.sin(3 * th + 0.9 * t + ph + z.i) + 0.4 * Math.sin(5 * th - 0.7 * t + 1 + ph);
      off += z.s * gauss(th, z.c, 0.8) * wave;
    }
    const r = R + A * off;
    d += `${k === 0 ? 'M' : 'L'}${(50 + r * Math.cos(th)).toFixed(2)} ${(50 + r * Math.sin(th)).toFixed(2)}`;
  }
  return `${d}Z`;
}

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

/** The color at u (0 to 1) along the stops. */
function along(stops: readonly string[], u: number): string {
  const x = u * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const a = rgb(stops[i] ?? '#000000');
  const b = rgb(stops[i + 1] ?? '#000000');
  const k = x - i;
  return `rgb(${a.map((v, j) => Math.round(v + ((b[j] ?? 0) - v) * k)).join(' ')})`;
}

export interface Strand {
  d: string;
  /** Colors in the dark and light themes. */
  dark: string;
  light: string;
  width: number;
  opacity: number;
}

/**
 * The strands of a logo of `size` px at time t (in a 100 × 100 view box).
 * `steps`: points per outline (default: 160, or 90 when small).
 */
export function logoStrands(size: number, t: number, steps?: number): Strand[] {
  const small = size < SMALL_SIZE;
  const n = small ? 2 : STRANDS;
  // Drawn for 190 px; smaller logos get thicker strands (up to 1.8×).
  const thicken = Math.min(1.8, Math.max(1, 190 / size));
  return Array.from({ length: n }, (_, j) => {
    const u = j / (n - 1);
    return {
      d: outline(
        t,
        small ? 32 : 34,
        (small ? 9 : AMPLITUDE) * (1 - (1 - MIN_AMPLITUDE) * u),
        j * (small ? 1.6 : SPREAD),
        steps ?? (small ? 90 : 160),
      ),
      dark: along(DARK, u),
      light: along(LIGHT, u),
      width: small ? (j === 0 ? 8 : 6) : (WIDTH - 0.3 * u) * thicken,
      opacity: small ? 1 : 1 - (1 - MIN_OPACITY) * u,
    };
  });
}

/** The halo for a logo of `size` px, and its color. */
export function logoGlow(size: number): { radius: number; color: string } {
  return { radius: (GLOW * size) / 190, color: DARK[0] ?? '#f472b6' };
}

/** The still favicon, as SVG: it follows the browser's light or dark scheme. */
export function faviconHref(): string {
  const strands = logoStrands(32, STILL_TIME);
  const css = strands
    .map(
      (s, j) =>
        `.s${String(j)}{stroke:${s.light}}@media (prefers-color-scheme:dark){.s${String(j)}{stroke:${s.dark}}}`,
    )
    .join('');
  const paths = strands
    .map(
      (s, j) =>
        `<path class="s${String(j)}" d="${s.d}" fill="none" stroke-width="${String(s.width)}" stroke-linejoin="round"/>`,
    )
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>${css}</style>${paths}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Sets the page's favicon (once: it never changes). */
export function useFavicon(): void {
  useEffect(() => {
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/svg+xml';
      document.head.appendChild(link);
    }
    link.href = faviconHref();
  }, []);
}
