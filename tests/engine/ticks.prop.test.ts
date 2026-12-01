/**
 * Property-based tests for ticks.ts.
 * R4.4: tick positions strictly increase.
 * R4.5: labelled ticks ≥ 7 mm apart.
 */
import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { generateTicks } from '../../src/engine/ticks';
import { buildScale } from '../../src/engine/scales';
import { parse } from '../../src/engine/parse';
import type { Term } from '../../src/engine/separate';

function linearTerm(varName: string): Term {
  const r = parse(varName);
  if (!r.ok) throw new Error(r.error);
  return { variable: varName, node: r.value };
}

describe('ticks.prop', () => {
  it('R4.4: tick positions strictly increase', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1000, max: 0, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 1, max: 1000, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 20, max: 500, noNaN: true, noDefaultInfinity: true }),
        (lo, hiOffset, heightMm) => {
          const xMin = lo;
          const xMax = lo + hiOffset;
          if (xMax - xMin < 0.01) return true;

          const sr = buildScale(linearTerm('x'), xMin, xMax, heightMm, 'sum');
          if (!sr.ok) return true;

          const tr = generateTicks(sr.value);
          if (!tr.ok) return true;

          const positions = tr.value.ticks.map(t => t.positionMm);
          for (let i = 1; i < positions.length; i++) {
            if (positions[i]! <= positions[i - 1]!) return false;
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });

  it('R4.5: labelled ticks ≥ 7 mm apart', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1000, max: 0, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 1, max: 1000, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 20, max: 500, noNaN: true, noDefaultInfinity: true }),
        (lo, hiOffset, heightMm) => {
          const xMin = lo;
          const xMax = lo + hiOffset;
          if (xMax - xMin < 0.01) return true;

          const sr = buildScale(linearTerm('x'), xMin, xMax, heightMm, 'sum');
          if (!sr.ok) return true;

          const tr = generateTicks(sr.value);
          if (!tr.ok) return true;

          const labelled = tr.value.ticks.filter(t => t.label !== null);
          for (let i = 1; i < labelled.length; i++) {
            const gap = Math.abs(labelled[i]!.positionMm - labelled[i - 1]!.positionMm);
            if (gap < 7.0 - 1e-6) return false;
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });
});
