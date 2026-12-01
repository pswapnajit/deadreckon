import { describe, it, expect } from 'vitest';
import { separate, type SeparableForm } from '../../src/engine/separate';
import { parse } from '../../src/engine/parse';
import { evaluate } from '../../src/engine/ast';

function parseOk(src: string) {
  const r = parse(src);
  if (!r.ok) throw new Error(`parse: ${r.error}`);
  return r.value;
}

function separateOk(src: string, outputVar: string, ranges: Record<string, [number, number]>): SeparableForm {
  const rhs = parseOk(src);
  const r = separate(rhs, outputVar, ranges);
  if (!r.ok) throw new Error(`separate: ${r.error}`);
  return r.value;
}

// ---------------------------------------------------------------------------
// Additive cases
// ---------------------------------------------------------------------------
describe('separate — additive', () => {
  it('x + y separates into sum with two terms', () => {
    const form = separateOk('x + y', 'z', { x: [0, 10], y: [0, 10] });
    expect(form.kind).toBe('sum');
    expect(form.terms).toHaveLength(2);
    const vars = new Set(form.terms.map(t => t.variable));
    expect(vars).toContain('x');
    expect(vars).toContain('y');
    expect(form.constant).toBeCloseTo(0, 10);
  });

  it('2*x + 3*y + 1 gives constant=1', () => {
    const form = separateOk('2*x + 3*y + 1', 'z', { x: [0, 10], y: [0, 10] });
    expect(form.kind).toBe('sum');
    expect(form.constant).toBeCloseTo(1, 10);
    expect(form.terms).toHaveLength(2);
  });

  it('ln(x) + sqrt(y)', () => {
    const form = separateOk('ln(x) + sqrt(y)', 'z', { x: [1, 100], y: [0, 100] });
    expect(form.kind).toBe('sum');
    const xTerm = form.terms.find(t => t.variable === 'x')!;
    expect(xTerm).toBeDefined();
    // Verify evaluation: ln(e) + sqrt(4) = 1 + 2 = 3
    const r = evaluate(xTerm.node, { x: Math.E });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeCloseTo(1, 10);
  });

  it('a^2 + b^2', () => {
    const form = separateOk('a^2 + b^2', 'z', { a: [0, 10], b: [0, 10] });
    expect(form.kind).toBe('sum');
    expect(form.terms).toHaveLength(2);
  });

  it('evaluation agreement: 2*x + 3*y + 1 at x=5, y=4', () => {
    const rhs = parseOk('2*x + 3*y + 1');
    const form = separateOk('2*x + 3*y + 1', 'z', { x: [0, 10], y: [0, 10] });
    const env = { x: 5, y: 4 };

    const direct = evaluate(rhs, env);
    expect(direct.ok).toBe(true);
    if (!direct.ok) return;

    // sum of terms + constant
    let sum = form.constant;
    for (const term of form.terms) {
      const r = evaluate(term.node, env);
      expect(r.ok).toBe(true);
      if (r.ok) sum += r.value;
    }
    expect(sum).toBeCloseTo(direct.value, 9);
  });
});

// ---------------------------------------------------------------------------
// Multiplicative cases
// ---------------------------------------------------------------------------
describe('separate — multiplicative', () => {
  it('x * y separates into product', () => {
    const form = separateOk('x * y', 'z', { x: [1, 10], y: [1, 10] });
    expect(form.kind).toBe('product');
    expect(form.terms).toHaveLength(2);
  });

  it('evaluation agreement: x * y at x=3, y=4 — ln form sums to ln(12)', () => {
    const form = separateOk('x * y', 'z', { x: [1, 10], y: [1, 10] });
    const env = { x: 3, y: 4 };
    let lnSum = form.constant;
    for (const term of form.terms) {
      const r = evaluate(term.node, env);
      expect(r.ok).toBe(true);
      if (r.ok) lnSum += r.value;
    }
    expect(lnSum).toBeCloseTo(Math.log(12), 9);
  });
});

// ---------------------------------------------------------------------------
// Error cases
// ---------------------------------------------------------------------------
describe('separate — errors', () => {
  it('x*y + y mixes variables — error', () => {
    const rhs = parseOk('x*y + y');
    const r = separate(rhs, 'z', { x: [0, 10], y: [0, 10] });
    expect(r.ok).toBe(false);
  });

  it('multiplicative with factor that is zero — error', () => {
    // (x - x) * y = 0 when x=5 — not strictly positive
    const rhs = parseOk('(x - x) * y');
    const r = separate(rhs, 'z', { x: [1, 10], y: [1, 10] });
    expect(r.ok).toBe(false);
  });
});
