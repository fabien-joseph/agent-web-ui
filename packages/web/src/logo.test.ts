import { describe, expect, it } from 'vitest';
import { faviconHref, logoStrands, outline, STILL_TIME } from './logo.ts';

describe('logo', () => {
  it('draws a closed outline that changes with time, around the given radius', () => {
    const still = outline(STILL_TIME, 34, 6, 0, 160);
    expect(still).toMatch(/^M[\d.]+ [\d.]+(L[\d.]+ [\d.]+){159}Z$/);
    expect(outline(STILL_TIME, 34, 6, 0, 160)).toBe(still);
    expect(outline(STILL_TIME + 1, 34, 6, 0, 160)).not.toBe(still);
    // Without waves, a circle of radius 34 around the center.
    expect(outline(0, 34, 0, 0, 4)).toMatch(/^M84\.00 50\.00L/);
  });

  it('draws six thin strands when large, two thick ones when small', () => {
    const large = logoStrands(140, STILL_TIME);
    expect(large).toHaveLength(6);
    expect(large.map((s) => s.opacity.toFixed(2))).toEqual([
      '1.00',
      '0.86',
      '0.72',
      '0.58',
      '0.44',
      '0.30',
    ]);
    expect(large[0]).toMatchObject({ dark: 'rgb(244 114 182)', light: 'rgb(219 39 119)' });
    expect(large[5]).toMatchObject({ dark: 'rgb(251 191 36)', light: 'rgb(217 119 6)' });
    const small = logoStrands(20, STILL_TIME);
    expect(small.map((s) => s.width)).toEqual([8, 6]);
  });

  it('makes a still SVG favicon that follows the color scheme', () => {
    const href = faviconHref();
    expect(href.startsWith('data:image/svg+xml,')).toBe(true);
    const svg = decodeURIComponent(href.slice('data:image/svg+xml,'.length));
    expect(svg).toContain('@media (prefers-color-scheme:dark)');
    expect(svg.match(/<path /g)).toHaveLength(2);
    expect(faviconHref()).toBe(href);
  });
});
