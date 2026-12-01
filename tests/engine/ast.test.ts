import { describe, it, expect } from 'vitest';
import {
  evaluate, variables, toString,
  type ASTNode, type Num, type Var, type BinOp, type UnaryOp, type Call,
} from '../../src/engine/ast';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const num  = (value: number): Num     => ({ kind: 'Num', value });
const vr   = (name: string):  Var     => ({ kind: 'Var', name });
const binop = (op: BinOp['op'], left: ASTNode, right: ASTNode): BinOp =>
  ({ kind: 'BinOp', op, left, right });
const neg  = (operand: ASTNode): UnaryOp => ({ kind: 'UnaryOp', op: '-', operand });
const call = (fn: Call['fn'], arg: ASTNode): Call => ({ kind: 'Call', fn, arg });

// ---------------------------------------------------------------------------
// evaluate — basic
// ---------------------------------------------------------------------------
describe('evaluate', () => {
  it('Num literal', () => {
    expect(evaluate(num(42), {})).toEqual({ ok: true, value: 42 });
  });

  it('Var lookup', () => {
    expect(evaluate(vr('x'), { x: 7 })).toEqual({ ok: true, value: 7 });
  });

  it('Var missing returns error', () => {
    const r = evaluate(vr('z'), {});
    expect(r.ok).toBe(false);
  });

  it('UnaryOp negation', () => {
    expect(evaluate(neg(num(5)), {})).toEqual({ ok: true, value: -5 });
  });

  it('BinOp +', () => {
    expect(evaluate(binop('+', num(3), num(4)), {})).toEqual({ ok: true, value: 7 });
  });

  it('BinOp -', () => {
    expect(evaluate(binop('-', num(10), num(3)), {})).toEqual({ ok: true, value: 7 });
  });

  it('BinOp *', () => {
    expect(evaluate(binop('*', num(6), num(7)), {})).toEqual({ ok: true, value: 42 });
  });

  it('BinOp / normal', () => {
    expect(evaluate(binop('/', num(10), num(4)), {})).toEqual({ ok: true, value: 2.5 });
  });

  it('BinOp / by zero returns error', () => {
    const r = evaluate(binop('/', num(1), num(0)), {});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/[Dd]ivision by zero/);
  });

  it('BinOp ^ integer', () => {
    expect(evaluate(binop('^', num(2), num(10)), {})).toEqual({ ok: true, value: 1024 });
  });

  it('BinOp ^ negative base non-integer exponent returns error', () => {
    const r = evaluate(binop('^', num(-2), num(0.5)), {});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/negative/i);
  });

  it('BinOp ^ negative base integer exponent is allowed', () => {
    const r = evaluate(binop('^', num(-2), num(3)), {});
    expect(r).toEqual({ ok: true, value: -8 });
  });

  // Call — each supported function
  it('Call ln positive', () => {
    const r = evaluate(call('ln', num(Math.E)), {});
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeCloseTo(1, 10);
  });

  it('Call ln zero returns error', () => {
    const r = evaluate(call('ln', num(0)), {});
    expect(r.ok).toBe(false);
  });

  it('Call ln negative returns error', () => {
    const r = evaluate(call('ln', num(-1)), {});
    expect(r.ok).toBe(false);
  });

  it('Call log positive', () => {
    const r = evaluate(call('log', num(100)), {});
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeCloseTo(2, 10);
  });

  it('Call log zero returns error', () => {
    const r = evaluate(call('log', num(0)), {});
    expect(r.ok).toBe(false);
  });

  it('Call sqrt non-negative', () => {
    const r = evaluate(call('sqrt', num(9)), {});
    expect(r).toEqual({ ok: true, value: 3 });
  });

  it('Call sqrt zero', () => {
    const r = evaluate(call('sqrt', num(0)), {});
    expect(r).toEqual({ ok: true, value: 0 });
  });

  it('Call sqrt negative returns error', () => {
    const r = evaluate(call('sqrt', num(-1)), {});
    expect(r.ok).toBe(false);
  });

  it('Call abs', () => {
    expect(evaluate(call('abs', num(-7)), {})).toEqual({ ok: true, value: 7 });
  });

  it('Call sin', () => {
    const r = evaluate(call('sin', num(0)), {});
    expect(r).toEqual({ ok: true, value: 0 });
  });

  it('Call cos', () => {
    const r = evaluate(call('cos', num(0)), {});
    expect(r).toEqual({ ok: true, value: 1 });
  });

  it('Call tan', () => {
    const r = evaluate(call('tan', num(0)), {});
    expect(r).toEqual({ ok: true, value: 0 });
  });

  it('Call exp', () => {
    const r = evaluate(call('exp', num(1)), {});
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeCloseTo(Math.E, 10);
  });

  // Nested / compound
  it('nested: (x + 2) * 3', () => {
    const tree = binop('*', binop('+', vr('x'), num(2)), num(3));
    expect(evaluate(tree, { x: 5 })).toEqual({ ok: true, value: 21 });
  });

  it('error propagates through BinOp', () => {
    const tree = binop('+', binop('/', num(1), num(0)), num(1));
    const r = evaluate(tree, {});
    expect(r.ok).toBe(false);
  });

  it('error propagates through Call', () => {
    const tree = call('ln', binop('/', num(1), num(0)));
    const r = evaluate(tree, {});
    expect(r.ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// variables
// ---------------------------------------------------------------------------
describe('variables', () => {
  it('Num has no variables', () => {
    expect(variables(num(1))).toEqual(new Set());
  });

  it('Var returns its name', () => {
    expect(variables(vr('x'))).toEqual(new Set(['x']));
  });

  it('BinOp collects both sides', () => {
    const tree = binop('+', vr('a'), vr('b'));
    expect(variables(tree)).toEqual(new Set(['a', 'b']));
  });

  it('deduplicates', () => {
    const tree = binop('*', vr('x'), vr('x'));
    expect(variables(tree)).toEqual(new Set(['x']));
  });

  it('nested', () => {
    const tree = binop('+', binop('*', vr('x'), vr('y')), vr('z'));
    expect(variables(tree)).toEqual(new Set(['x', 'y', 'z']));
  });
});

// ---------------------------------------------------------------------------
// toString
// ---------------------------------------------------------------------------
describe('toString', () => {
  it('Num', () => expect(toString(num(3))).toBe('3'));
  it('Var', () => expect(toString(vr('x'))).toBe('x'));
  it('UnaryOp', () => expect(toString(neg(vr('x')))).toBe('-x'));
  it('BinOp +', () => expect(toString(binop('+', vr('x'), vr('y')))).toBe('x + y'));
  it('BinOp *', () => expect(toString(binop('*', vr('x'), vr('y')))).toBe('x * y'));
  it('BinOp ^ right-assoc no extra parens', () => {
    // 2^3^4 should be 2 ^ 3 ^ 4 (right-assoc, no extra parens on right)
    const tree = binop('^', num(2), binop('^', num(3), num(4)));
    expect(toString(tree)).toBe('2 ^ 3 ^ 4');
  });
  it('lower-prec child gets parens', () => {
    // (x + y) * z — the + must be wrapped
    const tree = binop('*', binop('+', vr('x'), vr('y')), vr('z'));
    expect(toString(tree)).toBe('(x + y) * z');
  });
  it('Call ln', () => expect(toString(call('ln', vr('x')))).toBe('ln(x)'));
  it('Call sqrt', () => expect(toString(call('sqrt', vr('y')))).toBe('sqrt(y)'));
});
