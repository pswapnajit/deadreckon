import { describe, it, expect } from 'vitest';
import { bisect, readIsopleth } from '../../src/engine/read';
import { layout } from '../../src/engine/layout';
import { separate } from '../../src/engine/separate';
import { parse } from '../../src/engine/parse';

// ---------------------------------------------------------------------------
// bisect
// ---------------------------------------------------------------------------
describe('bisect', () => {
  it('finds root of f(x) = x - 3 in [0, 10]', () => {
    const r = bisect(x => x - 3, 0, 10);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeCloseTo(3, 10);
  });

  it('finds root of f(x) = x^2 - 2 in [0, 2]', () => {
    const r = bisect(x => x * x - 2, 0, 2);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeCloseTo(Math.SQRT2, 10);
  });

  it('returns error when same sign', () => {
    const r = bisect(x => x + 1, 1, 10); // always positive
    expect(r.ok).toBe(false);
  });

  it('handles f(lo) = 0', () => {
    const r = bisect(x => x, 0, 1);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeCloseTo(0, 10);
  });

  it('handles f(hi) = 0', () => {
    const r = bisect(x => x - 1, 0, 1);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeCloseTo(1, 10);
  });
});

// ---------------------------------------------------------------------------
// readIsopleth — z = x + y, known x=3, y=4, expect z≈7
// ---------------------------------------------------------------------------
describe('readIsopleth', () => {
  function buildGeo() {
    const rhs = parse('x + y');
    if (!rhs.ok) throw new Error(rhs.error);
    const ranges = { x: [0, 10] as [number, number], y: [0, 10] as [number, number] };
    const form = separate(rhs.value, 'z', ranges);
    if (!form.ok) throw new Error(form.error);
    const geo = layout(form.value, ranges, 'A4');
    if (!geo.ok) throw new Error(geo.error);
    return geo.value;
  }

  it('z = x + y: x=3, y=4 → z ≈ 7', () => {
    const geo = buildGeo();
    const xColIdx  = geo.columns.findIndex(c => c.variable === 'x');
    const yColIdx  = geo.columns.findIndex(c => c.variable === 'y');

    const xCol = geo.columns[xColIdx]!;
    const yCol = geo.columns[yColIdx]!;

    const px = xCol.scale.position(3);
    const py = yCol.scale.position(4);
    if (!px.ok) throw new Error(px.error);
    if (!py.ok) throw new Error(py.error);

    const result = readIsopleth(
      geo,
      { scaleIndex: xColIdx, positionMm: px.value },
      { scaleIndex: yColIdx, positionMm: py.value },
    );

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.value).toBeCloseTo(7, 6);
  });

  it('invalid scale index returns error', () => {
    const geo = buildGeo();
    const r = readIsopleth(geo, { scaleIndex: 99, positionMm: 0 }, { scaleIndex: 0, positionMm: 0 });
    expect(r.ok).toBe(false);
  });
});
