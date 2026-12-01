/**
 * printable-sheet spec, tasks 16 and 18: the sheet renderer's properties.
 * Properties 2, 4, 5 and 6 from .kiro/specs/printable-sheet/design.md.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { buildNomogram } from '../../src/engine/pipeline';
import type { PaperSize } from '../../src/engine/layout';
import { renderSheet, type SheetMeta } from '../../src/render/sheet';
import { SPECIMENS, rangesOf } from '../../src/specimens';

function metaFor(vars: string[], ranges: Record<string, [number, number]>, paper: PaperSize, isMedical: boolean, example?: Record<string, number>): SheetMeta {
  return {
    title: 'Test sheet',
    formulaDisplay: 'z = …',
    output: { name: 'z', label: 'answer', unit: 'u' },
    vars: Object.fromEntries(vars.map((v) => [v, { label: v.toUpperCase(), unit: 'u' }])),
    ranges,
    exampleInputs: example,
    isMedical,
    paperSize: paper,
    link: 'https://pswapnajit.github.io/deadreckon/',
  };
}

/** Random separable formulas the engine supports, with positive ranges. */
const formulaArb = fc.record({
  shape: fc.constantFrom('a + b', 'a * b', 'a * b / c', 'a + b + c', 'sqrt(a * b)', 'a * b * c / d', 'a^2 * b'),
  lo: fc.array(fc.double({ min: 0.5, max: 50, noNaN: true }), { minLength: 4, maxLength: 4 }),
  span: fc.array(fc.double({ min: 1.5, max: 40, noNaN: true }), { minLength: 4, maxLength: 4 }),
  paper: fc.constantFrom<PaperSize>('A4', 'Letter'),
  medical: fc.boolean(),
});

function build(c: { shape: string; lo: number[]; span: number[]; paper: PaperSize; medical: boolean }) {
  const names = ['a', 'b', 'c', 'd'].filter((v) => new RegExp(`\\b${v}\\b`).test(c.shape));
  const ranges: Record<string, [number, number]> = {};
  names.forEach((v, i) => (ranges[v] = [c.lo[i]!, c.lo[i]! * c.span[i]!]));
  const built = buildNomogram(`z = ${c.shape}`, ranges, c.paper);
  if (!built.ok) throw new Error(built.error);
  const mid = Object.fromEntries(names.map((v) => [v, Math.sqrt(ranges[v]![0] * ranges[v]![1])]));
  return { built: built.value, meta: metaFor(names, ranges, c.paper, c.medical, mid) };
}

/** Every x/y-like coordinate attribute in the SVG body. */
function coords(svg: string): { x: number[]; y: number[] } {
  const x: number[] = [], y: number[] = [];
  svg = svg.replace(/<rect class="dr-paper"[^>]*>/, ''); // the paper itself
  for (const m of svg.matchAll(/\s(x|x1|x2|cx|y|y1|y2|cy)="(-?[\d.]+)"/g)) {
    (m[1]!.startsWith('x') || m[1] === 'cx' ? x : y).push(Number(m[2]));
  }
  return { x, y };
}

describe('renderSheet properties', () => {
  it('S2-R10 Property 2: everything lies on the paper, inside the margins', () => {
    fc.assert(
      fc.property(formulaArb, (c) => {
        const { built, meta } = build(c);
        const r = renderSheet(built.geometry, built.certificate, meta);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const { widthMm: W, heightMm: H, marginMm: M } = built.geometry.paper;
        const { x, y } = coords(r.value);
        for (const v of x) expect(v).toBeGreaterThanOrEqual(M - 0.5), expect(v).toBeLessThanOrEqual(W - M + 0.5);
        for (const v of y) expect(v).toBeGreaterThanOrEqual(M - 0.5), expect(v).toBeLessThanOrEqual(H - M + 0.5);
      }),
      { numRuns: 120 },
    );
  });

  it('S2-R3 Property 4: the accuracy certificate is always printed', () => {
    fc.assert(
      fc.property(formulaArb, (c) => {
        const { built, meta } = build(c);
        const r = renderSheet(built.geometry, built.certificate, meta);
        if (!r.ok) throw new Error(r.error);
        expect(r.value).toContain(`±${built.certificate.worstCasePercent.replace('%', '')} %`);
        expect(r.value).toContain(`Checked at ${built.certificate.sampleCount} points`);
      }),
      { numRuns: 120 },
    );
  });

  it('S2-R12 Property 5: rendering is deterministic', () => {
    fc.assert(
      fc.property(formulaArb, (c) => {
        const { built, meta } = build(c);
        const a = renderSheet(built.geometry, built.certificate, meta);
        const b = renderSheet(built.geometry, built.certificate, meta);
        expect(a).toEqual(b);
      }),
      { numRuns: 60 },
    );
  });

  it('S2-R8 Property 6: output is a well-formed, script-free SVG', () => {
    fc.assert(
      fc.property(formulaArb, (c) => {
        const { built, meta } = build(c);
        const r = renderSheet(built.geometry, built.certificate, meta);
        if (!r.ok) throw new Error(r.error);
        const s = r.value;
        expect(s).toMatch(/<svg[^>]+viewBox="0 0 [\d.]+ [\d.]+"/);
        expect(s).not.toMatch(/<script/i);
        expect(s).not.toMatch(/\son\w+="/i);
        expect((s.match(/<g[\s>]/g) ?? []).length).toBe((s.match(/<\/g>/g) ?? []).length);
        expect((s.match(/<text[\s>]/g) ?? []).length).toBe((s.match(/<\/text>/g) ?? []).length);
      }),
      { numRuns: 120 },
    );
  });

  it('S2-R6: medical sheets carry the safety note, others do not', () => {
    for (const sp of SPECIMENS) {
      const built = buildNomogram(sp.formula, rangesOf(sp), 'A4');
      if (!built.ok) throw new Error(built.error);
      const meta = metaFor(Object.keys(sp.vars), rangesOf(sp), 'A4', sp.isMedical, sp.example);
      const r = renderSheet(built.value.geometry, built.value.certificate, meta);
      if (!r.ok) throw new Error(r.error);
      expect(/second person|local protocol/i.test(r.value)).toBe(sp.isMedical);
    }
  });

  it('user-supplied text is escaped', () => {
    const { built, meta } = build({ shape: 'a * b', lo: [1, 1, 1, 1], span: [10, 10, 10, 10], paper: 'A4', medical: false });
    const r = renderSheet(built.geometry, built.certificate, { ...meta, title: '<script>alert(1)</script> & "x"' });
    if (!r.ok) throw new Error(r.error);
    expect(r.value).not.toContain('<script>');
    expect(r.value).toContain('&lt;script&gt;');
  });
});
