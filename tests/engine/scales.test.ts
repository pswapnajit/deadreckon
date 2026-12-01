import { describe, it, expect } from 'vitest';
import { buildScale } from '../../src/engine/scales';
import { parse } from '../../src/engine/parse';
import type { Term } from '../../src/engine/separate';

function parseTerm(src: string, varName: string): Term {
  const r = parse(src);
  if (!r.ok) throw new Error(`parse: ${r.error}`);
  return { variable: varName, node: r.value };
}

describe('buildScale — linear scale f(x)=x over [0,100] at 200mm', () => {
  const term = parseTerm('x', 'x');
  const height = 200;
  let scale: ReturnType<typeof buildScale>;

  it('builds without error', () => {
    scale = buildScale(term, 0, 100, height, 'sum');
    expect(scale.ok).toBe(true);
  });

  it('position(0) = 0', () => {
    const s = buildScale(term, 0, 100, height, 'sum');
    if (!s.ok) throw new Error(s.error);
    const p = s.value.position(0);
    expect(p.ok).toBe(true);
    if (p.ok) expect(p.value).toBeCloseTo(0, 10);
  });

  it('position(50) = 100 mm', () => {
    const s = buildScale(term, 0, 100, height, 'sum');
    if (!s.ok) throw new Error(s.error);
    const p = s.value.position(50);
    expect(p.ok).toBe(true);
    if (p.ok) expect(p.value).toBeCloseTo(100, 8);
  });

  it('position(100) = 200 mm', () => {
    const s = buildScale(term, 0, 100, height, 'sum');
    if (!s.ok) throw new Error(s.error);
    const p = s.value.position(100);
    expect(p.ok).toBe(true);
    if (p.ok) expect(p.value).toBeCloseTo(200, 8);
  });

  it('value(position(50)) ≈ 50', () => {
    const s = buildScale(term, 0, 100, height, 'sum');
    if (!s.ok) throw new Error(s.error);
    const p = s.value.position(50);
    if (!p.ok) throw new Error(p.error);
    const v = s.value.value(p.value);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.value).toBeCloseTo(50, 8);
  });

  it('value(position(0)) ≈ 0', () => {
    const s = buildScale(term, 0, 100, height, 'sum');
    if (!s.ok) throw new Error(s.error);
    const p = s.value.position(0);
    if (!p.ok) throw new Error(p.error);
    const v = s.value.value(p.value);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.value).toBeCloseTo(0, 8);
  });

  it('position outside domain returns error', () => {
    const s = buildScale(term, 0, 100, height, 'sum');
    if (!s.ok) throw new Error(s.error);
    const p = s.value.position(101);
    expect(p.ok).toBe(false);
  });

  it('value outside range returns error', () => {
    const s = buildScale(term, 0, 100, height, 'sum');
    if (!s.ok) throw new Error(s.error);
    const v = s.value.value(300);
    expect(v.ok).toBe(false);
  });
});

describe('buildScale — log scale f(x)=ln(x) over [1,100] at 200mm (sum)', () => {
  const term = parseTerm('ln(x)', 'x');
  const height = 200;

  it('builds without error', () => {
    const s = buildScale(term, 1, 100, height, 'sum');
    expect(s.ok).toBe(true);
  });

  it('value(position(10)) ≈ 10', () => {
    const s = buildScale(term, 1, 100, height, 'sum');
    if (!s.ok) throw new Error(s.error);
    const p = s.value.position(10);
    if (!p.ok) throw new Error(p.error);
    const v = s.value.value(p.value);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.value).toBeCloseTo(10, 8);
  });
});

describe('buildScale — product kind: f(x)=x over [1,10] at 100mm', () => {
  // For product kind, the term node is already ln(x) from separate.ts.
  // Here we simulate a raw term and use kind='product', which applies ln inside buildScale.
  const term = parseTerm('x', 'x');
  const height = 100;

  it('builds in product mode (applies ln internally)', () => {
    const s = buildScale(term, 1, 10, height, 'product');
    expect(s.ok).toBe(true);
  });

  it('value(position(5)) ≈ 5 in product mode', () => {
    const s = buildScale(term, 1, 10, height, 'product');
    if (!s.ok) throw new Error(s.error);
    const p = s.value.position(5);
    if (!p.ok) throw new Error(p.error);
    const v = s.value.value(p.value);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.value).toBeCloseTo(5, 8);
  });
});

describe('buildScale — constant term rejects', () => {
  it('returns error for const term', () => {
    const term: Term = { variable: 'const', node: { kind: 'Num', value: 5 } };
    const r = buildScale(term, 0, 10, 100, 'sum');
    expect(r.ok).toBe(false);
  });
});
