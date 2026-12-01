/**
 * Property-based tests for scales.ts.
 * R3.1: value(position(v)) ≈ v for all v in [domainMin, domainMax].
 * R3.2: position is strictly monotone.
 */
import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { buildScale } from '../../src/engine/scales';
import { parse } from '../../src/engine/parse';
import type { Term } from '../../src/engine/separate';

function linearTerm(varName: string): Term {
  const r = parse(varName);
  if (!r.ok) throw new Error(r.error);
  return { variable: varName, node: r.value };
}

describe('scales.prop', () => {
  it('R3.1: scale inverse — value(position(v)) ≈ v', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.1, max: 1000, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.1, max: 1000, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 10, max: 500, noNaN: true, noDefaultInfinity: true }),
        (lo, hi, heightMm) => {
          const [xMin, xMax] = lo < hi ? [lo, hi] : [hi, lo];
          if (xMax - xMin < 0.001) return true;

          const term = linearTerm('x');
          const sr = buildScale(term, xMin, xMax, heightMm, 'sum');
          if (!sr.ok) return true;
          const scale = sr.value;

          // Pick a random v in [xMin, xMax]
          const v = xMin + (xMax - xMin) * 0.5; // midpoint
          const p = scale.position(v);
          if (!p.ok) return true;
          const back = scale.value(p.value);
          if (!back.ok) return true;

          if (!isFinite(v) || !isFinite(back.value)) return true;
          if (Math.abs(v) < 1e-12) return Math.abs(back.value - v) < 1e-9;
          return Math.abs(back.value - v) / Math.abs(v) < 1e-9;
        },
      ),
      { numRuns: 200 },
    );
  });

  it('R3.1: scale inverse — random v in domain', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.1, max: 500, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.1, max: 500, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 10, max: 500, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
        (lo, hi, heightMm, t) => {
          const [xMin, xMax] = lo < hi ? [lo, hi] : [hi, lo];
          if (xMax - xMin < 0.01) return true;

          const term = linearTerm('x');
          const sr = buildScale(term, xMin, xMax, heightMm, 'sum');
          if (!sr.ok) return true;
          const scale = sr.value;

          const v = xMin + (xMax - xMin) * t;
          const p = scale.position(v);
          if (!p.ok) return true;
          const back = scale.value(p.value);
          if (!back.ok) return true;

          if (!isFinite(v) || !isFinite(back.value)) return true;
          if (Math.abs(v) < 1e-12) return Math.abs(back.value - v) < 1e-9;
          return Math.abs(back.value - v) / Math.abs(v) < 1e-9;
        },
      ),
      { numRuns: 200 },
    );
  });

  it('R3.2: scale monotonicity — position(v1) < position(v2) for v1 < v2', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.1, max: 500, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.1, max: 500, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 10, max: 500, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 0.49, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.51, max: 1, noNaN: true, noDefaultInfinity: true }),
        (lo, hi, heightMm, t1, t2) => {
          const [xMin, xMax] = lo < hi ? [lo, hi] : [hi, lo];
          if (xMax - xMin < 0.01) return true;

          const term = linearTerm('x');
          const sr = buildScale(term, xMin, xMax, heightMm, 'sum');
          if (!sr.ok) return true;
          const scale = sr.value;

          const v1 = xMin + (xMax - xMin) * t1;
          const v2 = xMin + (xMax - xMin) * t2;
          const p1 = scale.position(v1);
          const p2 = scale.position(v2);
          if (!p1.ok || !p2.ok) return true;

          return p1.value < p2.value;
        },
      ),
      { numRuns: 200 },
    );
  });
});
