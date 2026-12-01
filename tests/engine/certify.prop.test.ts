/**
 * Property-based tests for certify.ts.
 * R7.1: worstCaseRelativeError is finite and ≥ 0 for any valid geometry.
 */
import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { certify } from '../../src/engine/certify';
import { layout } from '../../src/engine/layout';
import { separate } from '../../src/engine/separate';
import { parse } from '../../src/engine/parse';

describe('certify.prop', () => {
  it('R7.1: worstCaseRelativeError is finite and ≥ 0', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 100, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 1, max: 100, noNaN: true, noDefaultInfinity: true }),
        (xMax, yMax) => {
          const ranges = { x: [0, xMax] as [number, number], y: [0, yMax] as [number, number] };
          const rhs = parse('x + y');
          if (!rhs.ok) return true;
          const form = separate(rhs.value, 'z', ranges);
          if (!form.ok) return true;
          const geo = layout(form.value, ranges, 'A4');
          if (!geo.ok) return true;

          const cert = certify(geo.value);
          if (!cert.ok) return true;

          const { worstCaseRelativeError } = cert.value;
          return isFinite(worstCaseRelativeError) && worstCaseRelativeError >= 0;
        },
      ),
      { numRuns: 200 },
    );
  });
});
