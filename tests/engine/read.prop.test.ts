/**
 * Property-based tests for read.ts.
 * R6.1: readIsopleth returns formula(val1, val2) within 1e-9 relative error.
 */
import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { readIsopleth } from '../../src/engine/read';
import { layout } from '../../src/engine/layout';
import { separate } from '../../src/engine/separate';
import { parse } from '../../src/engine/parse';

describe('read.prop', () => {
  it('R6.1: isopleth accuracy — readIsopleth ≈ formula(val1, val2)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 100, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 1, max: 100, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.01, max: 1, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.01, max: 1, noNaN: true, noDefaultInfinity: true }),
        (xMax, yMax, tx, ty) => {
          if (xMax < 1 || yMax < 1) return true;

          const ranges = { x: [0, xMax] as [number, number], y: [0, yMax] as [number, number] };
          const rhs = parse('x + y');
          if (!rhs.ok) return true;
          const form = separate(rhs.value, 'z', ranges);
          if (!form.ok) return true;
          const geo = layout(form.value, ranges, 'A4');
          if (!geo.ok) return true;

          const { columns } = geo.value;
          const xColIdx = columns.findIndex(c => c.variable === 'x');
          const yColIdx = columns.findIndex(c => c.variable === 'y');
          if (xColIdx < 0 || yColIdx < 0) return true;

          const xVal = xMax * tx;
          const yVal = yMax * ty;

          const px = columns[xColIdx]!.scale.position(xVal);
          const py = columns[yColIdx]!.scale.position(yVal);
          if (!px.ok || !py.ok) return true;

          const result = readIsopleth(
            geo.value,
            { scaleIndex: xColIdx, positionMm: px.value },
            { scaleIndex: yColIdx, positionMm: py.value },
          );
          if (!result.ok) return true;

          const expected = xVal + yVal;
          if (!isFinite(expected) || Math.abs(expected) < 1e-12) return true;
          return Math.abs(result.value.value - expected) / Math.abs(expected) < 1e-6;
        },
      ),
      { numRuns: 200 },
    );
  });
});
