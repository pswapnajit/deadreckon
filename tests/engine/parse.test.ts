import { describe, it, expect } from 'vitest';
import { parse } from '../../src/engine/parse';
import { evaluate, toString, type ASTNode } from '../../src/engine/ast';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function ok(src: string): ASTNode {
  const r = parse(src);
  if (!r.ok) throw new Error(`parse failed: ${r.error}`);
  return r.value;
}

function structuralEq(a: ASTNode, b: ASTNode): boolean {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'Num':     return a.value === (b as typeof a).value;
    case 'Var':     return a.name  === (b as typeof a).name;
    case 'UnaryOp': return structuralEq(a.operand, (b as typeof a).operand);
    case 'Call':    return a.fn === (b as typeof a).fn && structuralEq(a.arg, (b as typeof a).arg);
    case 'BinOp':   return a.op === (b as typeof a).op
                        && structuralEq(a.left,  (b as typeof a).left)
                        && structuralEq(a.right, (b as typeof a).right);
  }
}

// ---------------------------------------------------------------------------
// Well-formed expressions
// ---------------------------------------------------------------------------
describe('parse — valid expressions', () => {
  it('z + w', () => {
    const tree = ok('z + w');
    expect(tree).toMatchObject({ kind: 'BinOp', op: '+',
      left:  { kind: 'Var', name: 'z' },
      right: { kind: 'Var', name: 'w' },
    });
  });

  it('x * y', () => {
    const tree = ok('x * y');
    expect(tree).toMatchObject({ kind: 'BinOp', op: '*',
      left:  { kind: 'Var', name: 'x' },
      right: { kind: 'Var', name: 'y' },
    });
  });

  it('ln(x) + sqrt(y)', () => {
    const tree = ok('ln(x) + sqrt(y)');
    expect(tree).toMatchObject({ kind: 'BinOp', op: '+',
      left:  { kind: 'Call', fn: 'ln',   arg: { kind: 'Var', name: 'x' } },
      right: { kind: 'Call', fn: 'sqrt', arg: { kind: 'Var', name: 'y' } },
    });
  });

  it('a^2 + b^2', () => {
    const tree = ok('a^2 + b^2');
    expect(tree).toMatchObject({ kind: 'BinOp', op: '+',
      left:  { kind: 'BinOp', op: '^', left: { kind: 'Var', name: 'a' }, right: { kind: 'Num', value: 2 } },
      right: { kind: 'BinOp', op: '^', left: { kind: 'Var', name: 'b' }, right: { kind: 'Num', value: 2 } },
    });
  });

  it('nested parentheses', () => {
    const tree = ok('((x + y) * z)');
    expect(tree).toMatchObject({ kind: 'BinOp', op: '*',
      left:  { kind: 'BinOp', op: '+', left: { kind: 'Var', name: 'x' }, right: { kind: 'Var', name: 'y' } },
      right: { kind: 'Var', name: 'z' },
    });
  });

  it('scientific notation: 1.5e3', () => {
    const tree = ok('1.5e3');
    expect(tree).toMatchObject({ kind: 'Num', value: 1500 });
  });

  it('scientific notation with negative exponent: 2.5e-2', () => {
    const tree = ok('2.5e-2');
    expect(tree).toMatchObject({ kind: 'Num', value: 0.025 });
  });

  it('whitespace is ignored', () => {
    const a = ok('x+y');
    const b = ok('x + y');
    expect(structuralEq(a, b)).toBe(true);
  });

  it('unary minus: -x', () => {
    const tree = ok('-x');
    expect(tree).toMatchObject({ kind: 'UnaryOp', op: '-', operand: { kind: 'Var', name: 'x' } });
  });

  it('power right-associativity: 2^3^4', () => {
    const tree = ok('2^3^4');
    // 2^(3^4), not (2^3)^4
    expect(tree).toMatchObject({ kind: 'BinOp', op: '^',
      left:  { kind: 'Num', value: 2 },
      right: { kind: 'BinOp', op: '^',
        left:  { kind: 'Num', value: 3 },
        right: { kind: 'Num', value: 4 },
      },
    });
  });

  it('all supported functions parse', () => {
    for (const fn of ['ln', 'log', 'sqrt', 'abs', 'sin', 'cos', 'tan', 'exp']) {
      const tree = ok(`${fn}(x)`);
      expect(tree).toMatchObject({ kind: 'Call', fn, arg: { kind: 'Var', name: 'x' } });
    }
  });

  it('evaluate agrees: ln(x) + sqrt(y) at x=e, y=4', () => {
    const tree = ok('ln(x) + sqrt(y)');
    const r = evaluate(tree, { x: Math.E, y: 4 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeCloseTo(3, 10); // ln(e) + sqrt(4) = 1 + 2 = 3
  });
});

// ---------------------------------------------------------------------------
// Syntax errors
// ---------------------------------------------------------------------------
describe('parse — syntax errors', () => {
  it('empty string', () => {
    const r = parse('');
    expect(r.ok).toBe(false);
  });

  it('unknown function', () => {
    const r = parse('foo(x)');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/foo/);
  });

  it('missing closing paren', () => {
    const r = parse('(x + y');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/\)/);
  });

  it('stray operator', () => {
    const r = parse('x +');
    expect(r.ok).toBe(false);
  });

  it('invalid character', () => {
    const r = parse('x @ y');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/@/);
  });
});

// ---------------------------------------------------------------------------
// Round-trip via toString
// ---------------------------------------------------------------------------
describe('parse — toString round-trip examples', () => {
  const cases = [
    'x + y',
    'x * y',
    'ln(x) + sqrt(y)',
    'a ^ 2 + b ^ 2',
    'x / y',
  ];

  for (const src of cases) {
    it(`round-trip: "${src}"`, () => {
      const tree1 = ok(src);
      const ser   = toString(tree1);
      const tree2Result = parse(ser);
      expect(tree2Result.ok).toBe(true);
      if (tree2Result.ok) expect(structuralEq(tree1, tree2Result.value)).toBe(true);
    });
  }
});
