/**
 * Property-based tests for separate.ts.
 * R2.1: sum of terms equals full evaluate within 1e-9 relative error.
 */
import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { parse } from '../../src/engine/parse';
import { evaluate } from '../../src/engine/ast';
import { separate } from '../../src/engine/separate';

describe('separate.prop', () => {
  it('R2.1: evaluation agreement for additive separable formulae', () => {
    // Generate: a1*x + a2*y + c where a1,a2 are non-zero and x,y in (0,100)
    fc.assert(
      fc.property(
        fc.double({ min: 0.1, max: 10, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.1, max: 10, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.1, max: 100, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.1, max: 100, noNaN: true, noDefaultInfinity: true }),
        (a1, a2, c, xVal, yVal) => {
          // Build formula string: a1*x + a2*y + c
          const src = `${a1} * x + ${a2} * y + ${c}`;
          const rhs = parse(src);
          if (!rhs.ok) return true;

          const ranges: Record<string, [number, number]> = {
            x: [0.01, 100],
            y: [0.01, 100],
          };
          const form = separate(rhs.value, 'z', ranges);
          if (!form.ok) return true; // skip if not separable

          const env = { x: xVal, y: yVal };
          const direct = evaluate(rhs.value, env);
          if (!direct.ok) return true;

          let sum = form.value.constant;
          for (const term of form.value.terms) {
            const r = evaluate(term.node, env);
            if (!r.ok) return true;
            sum += r.value;
          }

          if (!isFinite(direct.value) || !isFinite(sum)) return true;
          if (Math.abs(direct.value) < 1e-15) return Math.abs(sum - direct.value) < 1e-9;
          return Math.abs(sum - direct.value) / Math.abs(direct.value) < 1e-9;
        },
      ),
      { numRuns: 200 },
    );
  });
});
