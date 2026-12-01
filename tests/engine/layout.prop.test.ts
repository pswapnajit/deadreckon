/**
 * Property-based tests for layout.ts.
 * R5.1: collinearity invariant.
 * R9.1: paper bounds invariant.
 */
import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { layout } from '../../src/engine/layout';
import { separate } from '../../src/engine/separate';
import { parse } from '../../src/engine/parse';

describe('layout.prop', () => {
  it('R5.1: collinearity — isopleth through (x,y) hits output at formula(x,y)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.1, max: 50, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.1, max: 50, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.01, max: 1, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.01, max: 1, noNaN: true, noDefaultInfinity: true }),
        (xMax, yMax, tx, ty) => {
          const xMin = 0, yMin = 0;
          if (xMax < 1 || yMax < 1) return true;

          const ranges = { x: [xMin, xMax] as [number, number], y: [yMin, yMax] as [number, number] };
          const rhs = parse('x + y');
          if (!rhs.ok) return true;
          const form = separate(rhs.value, 'z', ranges);
          if (!form.ok) return true;
          const geo = layout(form.value, ranges, 'A4');
          if (!geo.ok) return true;

          const { columns } = geo.value;
          const xCol   = columns.find(c => c.variable === 'x');
          const yCol   = columns.find(c => c.variable === 'y');
          const outCol = columns.find(c => c.variable === 'output');
          if (!xCol || !yCol || !outCol) return true;

          const xVal = xMin + (xMax - xMin) * tx;
          const yVal = yMin + (yMax - yMin) * ty;

          const px = xCol.scale.position(xVal);
          const py = yCol.scale.position(yVal);
          if (!px.ok || !py.ok) return true;

          const yOut = px.value + (py.value - px.value) * (outCol.xMm - xCol.xMm) / (yCol.xMm - xCol.xMm);
          const vOut = outCol.scale.value(yOut);
          if (!vOut.ok) return true;

          const expected = xVal + yVal;
          if (!isFinite(expected) || Math.abs(expected) < 1e-12) return true;
          return Math.abs(vOut.value - expected) / Math.abs(expected) < 1e-6;
        },
      ),
      { numRuns: 200 },
    );
  });

  it('R9.1: paper bounds — all column xMm positions are within usable width', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 100, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 1, max: 100, noNaN: true, noDefaultInfinity: true }),
        (xMax, yMax) => {
          if (xMax < 1 || yMax < 1) return true;

          const ranges = { x: [0, xMax] as [number, number], y: [0, yMax] as [number, number] };
          const rhs = parse('x + y');
          if (!rhs.ok) return true;
          const form = separate(rhs.value, 'z', ranges);
          if (!form.ok) return true;
          const geo = layout(form.value, ranges, 'A4');
          if (!geo.ok) return true;

          const { paper, columns } = geo.value;
          const usableW = paper.widthMm - 2 * paper.marginMm;
          for (const col of columns) {
            if (col.xMm < 0 - 1e-9 || col.xMm > usableW + 1e-9) return false;
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });
});
