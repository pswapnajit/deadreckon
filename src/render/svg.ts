/**
 * Engine geometry -> SVG fragments, in millimetres (the sheet's viewBox is in mm).
 *
 * Every element carries both an inline black presentation attribute (so an exported or
 * printed SVG is pure black on white) and a class, so the screen stylesheet can restyle the
 * same markup in the Séance palette. CSS beats presentation attributes, print CSS restores ink.
 *
 * Invariant (S2-R1.2): a column at xMm is drawn at originX + xMm; a tick at positionMm is
 * drawn at footY - positionMm.
 */

import type { NomogramGeometry, ScaleColumn, PivotLine } from '../engine/layout';
import type { IsoplethTrace } from '../engine/read';

export const TICK_MM = { major: 2.8, mid: 1.8, minor: 1.1 } as const;
export const LABEL_FONT_MM = 2.6;

export type Frame = { originX: number; originY: number; heightMm: number };

export function frameOf(g: NomogramGeometry): Frame {
  return { originX: g.drawingOriginMm.x, originY: g.drawingOriginMm.y, heightMm: g.drawingHeightMm };
}

export const n = (v: number): string => (Math.round(v * 1000) / 1000).toString();

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Labels go outward: left of the first column, right of every other column. */
export function labelSide(index: number): -1 | 1 {
  return index === 0 ? -1 : 1;
}

export function renderScaleColumn(col: ScaleColumn, index: number, f: Frame): string {
  const x = f.originX + col.xMm;
  const foot = f.originY + f.heightMm;
  const top = foot - Math.max(col.scale.rangeMin, col.scale.rangeMax);
  const bottom = foot - Math.min(col.scale.rangeMin, col.scale.rangeMax);
  const side = labelSide(index);
  const parts: string[] = [];
  parts.push(
    `<line class="dr-scale" x1="${n(x)}" y1="${n(top)}" x2="${n(x)}" y2="${n(bottom)}" stroke="#000" stroke-width="0.35" stroke-linecap="square"/>`,
  );
  for (const t of col.ticks.ticks) {
    const y = foot - t.positionMm;
    const len = TICK_MM[t.level];
    parts.push(
      `<line class="dr-tick dr-tick-${t.level}" x1="${n(x)}" y1="${n(y)}" x2="${n(x + side * len)}" y2="${n(y)}" stroke="#000" stroke-width="${t.level === 'major' ? 0.3 : 0.18}"/>`,
    );
    if (t.label !== null) {
      const tx = x + side * (TICK_MM.major + 0.9);
      parts.push(
        `<text class="dr-label" x="${n(tx)}" y="${n(y)}" font-size="${LABEL_FONT_MM}" text-anchor="${side < 0 ? 'end' : 'start'}" dominant-baseline="central" fill="#000">${esc(t.label)}</text>`,
      );
    }
  }
  return `<g class="dr-column" data-variable="${esc(col.variable)}" data-x="${n(col.xMm)}">${parts.join('')}</g>`;
}

export function renderPivotLine(p: PivotLine, f: Frame): string {
  const x = f.originX + p.xMm;
  return (
    `<g class="dr-pivot" data-x="${n(p.xMm)}">` +
    `<line class="dr-pivot-line" x1="${n(x)}" y1="${n(f.originY)}" x2="${n(x)}" y2="${n(f.originY + f.heightMm)}" stroke="#000" stroke-width="0.25" stroke-dasharray="1.2 1.2"/>` +
    `</g>`
  );
}

export function renderIsopleth(trace: IsoplethTrace, f: Frame, cls = 'dr-example'): string {
  const foot = f.originY + f.heightMm;
  const parts: string[] = [];
  for (const s of trace.segments) {
    parts.push(
      `<line class="${cls}-line" x1="${n(f.originX + s.x1)}" y1="${n(foot - s.y1)}" x2="${n(f.originX + s.x2)}" y2="${n(foot - s.y2)}" stroke="#000" stroke-width="0.3" stroke-dasharray="2.2 1"/>`,
    );
    for (const [x, y] of [[s.x1, s.y1], [s.x2, s.y2]] as const) {
      parts.push(`<circle class="${cls}-dot" cx="${n(f.originX + x)}" cy="${n(foot - y)}" r="0.7" fill="#000"/>`);
    }
  }
  for (const p of trace.pivotPoints) {
    parts.push(`<circle class="${cls}-pivot" cx="${n(f.originX + p.x)}" cy="${n(foot - p.y)}" r="0.9" fill="none" stroke="#000" stroke-width="0.25"/>`);
  }
  const o = trace.outputPoint;
  parts.push(`<circle class="${cls}-hit" cx="${n(f.originX + o.x)}" cy="${n(foot - o.y)}" r="1.1" fill="none" stroke="#000" stroke-width="0.35"/>`);
  return `<g class="${cls}">${parts.join('')}</g>`;
}

/** All scale columns and pivot lines for a geometry. */
export function renderGeometry(g: NomogramGeometry): string {
  const f = frameOf(g);
  const cols = [...g.columns]
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.xMm - b.c.xMm);
  // Side is decided by left-to-right order so the leftmost scale labels outward.
  return [
    ...g.pivotLines.map((p) => renderPivotLine(p, f)),
    ...cols.map(({ c }, order) => renderScaleColumn(c, order, f)),
  ].join('');
}
