/**
 * Human-written acceptance tests: the engine must draw the real formulas DeadReckon
 * promises. These were written before the fix and drive the bugfix spec
 * .kiro/specs/real-formula-failures/.
 */
import { describe, expect, it } from 'vitest';
import { parse } from '../../src/engine/parse';
import { evaluate } from '../../src/engine/ast';
import { separate } from '../../src/engine/separate';
import { layout, type NomogramGeometry } from '../../src/engine/layout';
import { certify } from '../../src/engine/certify';

type Case = { name: string; formula: string; ranges: Record<string, [number, number]> };

const CASES: Case[] = [
  { name: 'IV drip rate (gtt/min)', formula: 'v * 20 / t', ranges: { v: [100, 1000], t: [30, 480] } },
  { name: 'BMI', formula: 'w / h^2', ranges: { w: [30, 150], h: [1.4, 2.0] } },
  { name: 'Mosteller BSA', formula: 'sqrt(h * w / 3600)', ranges: { h: [100, 200], w: [10, 120] } },
  { name: 'Cockcroft-Gault', formula: '(140 - age) * w / (72 * cr)', ranges: { age: [18, 90], w: [40, 120], cr: [0.5, 5] } },
  { name: 'Power from current', formula: 'i^2 * r', ranges: { i: [0.1, 10], r: [1, 1000] } },
  { name: 'Weighted sum', formula: 'a + 2*b - 3', ranges: { a: [0, 10], b: [0, 5] } },
  { name: 'Four inputs', formula: 'a * b * c / d', ranges: { a: [1, 10], b: [1, 10], c: [1, 10], d: [1, 10] } },
];

function build(c: Case): NomogramGeometry {
  const p = parse(c.formula);
  if (!p.ok) throw new Error(`parse: ${p.error}`);
  const s = separate(p.value, 'z', c.ranges);
  if (!s.ok) throw new Error(`separate: ${s.error}`);
  const g = layout(s.value, c.ranges, 'A4');
  if (!g.ok) throw new Error(`layout: ${g.error}`);
  return g.value;
}

/** Deterministic pseudo-random sequence (tests must not use Math.random). */
function* lcg(seed: number) {
  let x = seed >>> 0;
  for (;;) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; yield x / 2 ** 32; }
}

/**
 * Draws the straight lines a person would draw: first input to second input, crossing the
 * first pivot (or the output); from there to the next input, and so on. Returns the output value read.
 */
function readWithStraightedge(g: NomogramGeometry, inputs: Record<string, number>): number {
  const inCols = g.columns.filter((c) => c.variable !== 'output' && c.variable !== 'pivot');
  const out = g.columns.find((c) => c.variable === 'output')!;
  const pt = (col: (typeof inCols)[number]) => {
    const r = col.scale.position(inputs[col.variable]!);
    if (!r.ok) throw new Error(r.error);
    return { x: col.xMm, y: r.value };
  };
  let a = pt(inCols[0]!);
  for (let i = 1; i < inCols.length; i++) {
    const b = pt(inCols[i]!);
    const targetX = i < inCols.length - 1 ? g.pivotLines[i - 1]!.xMm : out.xMm;
    a = { x: targetX, y: a.y + ((b.y - a.y) * (targetX - a.x)) / (b.x - a.x) };
  }
  const v = out.scale.value(a.y);
  if (!v.ok) throw new Error(v.error);
  return v.value;
}

describe('acceptance: real formulas', () => {
  for (const c of CASES) {
    describe(c.name, () => {
      it('separates and lays out on A4', () => {
        expect(() => build(c)).not.toThrow();
      });

      it('keeps every column on the paper and at least 12 mm apart', () => {
        const g = build(c);
        const usableW = g.paper.widthMm - 2 * g.paper.marginMm;
        const xs = [...g.columns.map((col) => col.xMm), ...g.pivotLines.map((p) => p.xMm)].sort((p, q) => p - q);
        for (const x of xs) { expect(x).toBeGreaterThanOrEqual(-1e-9); expect(x).toBeLessThanOrEqual(usableW + 1e-9); }
        for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(12);
      });

      it('reads the true answer with a straightedge (relative error < 1e-6)', () => {
        const g = build(c);
        const ast = parse(c.formula);
        if (!ast.ok) throw new Error(ast.error);
        const rnd = lcg(42);
        for (let k = 0; k < 60; k++) {
          const env: Record<string, number> = {};
          for (const [v, [lo, hi]] of Object.entries(c.ranges)) env[v] = lo + (hi - lo) * rnd.next().value!;
          const truth = evaluate(ast.value, env);
          if (!truth.ok) throw new Error(truth.error);
          const read = readWithStraightedge(g, env);
          expect(Math.abs(read - truth.value) / Math.max(Math.abs(truth.value), 1e-12)).toBeLessThan(1e-6);
        }
      });

      it('labels every scale well: at least 4 labels, 7 mm apart, plain numbers', () => {
        const g = build(c);
        for (const col of g.columns) {
          const labelled = col.ticks.ticks.filter((t) => t.label !== null);
          expect(labelled.length, `${col.label} label count`).toBeGreaterThanOrEqual(4);
          const ys = labelled.map((t) => t.positionMm).sort((p, q) => p - q);
          for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThanOrEqual(7 - 1e-9);
          for (const t of labelled) {
            if (Math.abs(t.value) >= 1e-3 && Math.abs(t.value) < 1e6) expect(t.label, `${col.label}`).not.toMatch(/e[+-]/);
          }
        }
      });

      it('certifies a worst-case reading error under 5% on A4', () => {
        const cert = certify(build(c));
        if (!cert.ok) throw new Error(cert.error);
        expect(cert.value.worstCaseRelativeError).toBeLessThan(0.05);
      });
    });
  }
});
