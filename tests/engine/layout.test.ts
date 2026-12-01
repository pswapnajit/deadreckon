import { describe, it, expect } from 'vitest';
import { layout, type NomogramGeometry } from '../../src/engine/layout';
import { separate } from '../../src/engine/separate';
import { parse } from '../../src/engine/parse';

function buildLayout(formula: string, outputVar: string, ranges: Record<string, [number, number]>, paper: 'A4' | 'Letter' = 'A4'): NomogramGeometry {
  const rhs = parse(formula);
  if (!rhs.ok) throw new Error(`parse: ${rhs.error}`);
  const form = separate(rhs.value, outputVar, ranges);
  if (!form.ok) throw new Error(`separate: ${form.error}`);
  const geo = layout(form.value, ranges, paper);
  if (!geo.ok) throw new Error(`layout: ${geo.error}`);
  return geo.value;
}

describe('layout — two-input z = x + y on A4', () => {
  const ranges = { x: [0, 100] as [number, number], y: [0, 50] as [number, number] };
  let geo: NomogramGeometry;

  it('builds without error', () => {
    geo = buildLayout('x + y', 'z', ranges);
    expect(geo).toBeDefined();
  });

  it('has exactly 3 columns (x, y, output)', () => {
    geo = buildLayout('x + y', 'z', ranges);
    expect(geo.columns).toHaveLength(3);
  });

  it('column variables are x, y, output', () => {
    geo = buildLayout('x + y', 'z', ranges);
    const vars = new Set(geo.columns.map(c => c.variable));
    expect(vars).toContain('x');
    expect(vars).toContain('y');
    expect(vars).toContain('output');
  });

  it('no pivot lines for two-input', () => {
    geo = buildLayout('x + y', 'z', ranges);
    expect(geo.pivotLines).toHaveLength(0);
  });

  it('x-scale is the leftmost column, leaving room for its labels', () => {
    geo = buildLayout('x + y', 'z', ranges);
    const xCol = geo.columns.find(c => c.variable === 'x')!;
    expect(Math.min(...geo.columns.map(c => c.xMm))).toBeCloseTo(xCol.xMm, 6);
    expect(xCol.xMm).toBeGreaterThan(0);
  });

  it('output scale is between x and y scales', () => {
    geo = buildLayout('x + y', 'z', ranges);
    const xCol  = geo.columns.find(c => c.variable === 'x')!;
    const yCol  = geo.columns.find(c => c.variable === 'y')!;
    const outCol = geo.columns.find(c => c.variable === 'output')!;
    expect(outCol.xMm).toBeGreaterThan(xCol.xMm);
    expect(outCol.xMm).toBeLessThan(yCol.xMm);
  });

  it('drawing height fits under the title block with room for scale names', () => {
    geo = buildLayout('x + y', 'z', ranges);
    const { paper, drawingHeightMm } = geo;
    const available = paper.heightMm - 2 * paper.marginMm - paper.titleBlockMm;
    expect(drawingHeightMm).toBeLessThan(available);
    expect(drawingHeightMm).toBeGreaterThan(available - 20);
  });

  it('collinearity spot-check: x=10, y=20 → z=30', () => {
    geo = buildLayout('x + y', 'z', ranges);
    const xCol   = geo.columns.find(c => c.variable === 'x')!;
    const yCol   = geo.columns.find(c => c.variable === 'y')!;
    const outCol = geo.columns.find(c => c.variable === 'output')!;

    const px = xCol.scale.position(10);
    const py = yCol.scale.position(20);
    if (!px.ok) throw new Error(px.error);
    if (!py.ok) throw new Error(py.error);

    // Collinearity: y at xOut = px + (py - px) * (xOut - xX) / (xY - xX)
    const yOut = px.value + (py.value - px.value) * (outCol.xMm - xCol.xMm) / (yCol.xMm - xCol.xMm);
    const vOut = outCol.scale.value(yOut);
    if (!vOut.ok) throw new Error(vOut.error);

    expect(vOut.value).toBeCloseTo(30, 6);
  });
});

describe('layout — three-input z = x + y + w on A4', () => {
  const ranges = { x: [0, 10] as [number, number], y: [0, 10] as [number, number], w: [0, 10] as [number, number] };

  it('builds without error', () => {
    const geo = buildLayout('x + y + w', 'z', ranges);
    expect(geo).toBeDefined();
  });

  it('has at least one pivot line', () => {
    const geo = buildLayout('x + y + w', 'z', ranges);
    expect(geo.pivotLines.length).toBeGreaterThanOrEqual(1);
  });

  it('has 4 columns: x, y, w, output', () => {
    const geo = buildLayout('x + y + w', 'z', ranges);
    expect(geo.columns).toHaveLength(4);
  });
});
