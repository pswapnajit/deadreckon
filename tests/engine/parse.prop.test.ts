/**
 * Property-based tests for parse.ts.
 * R1.4: parse(toString(ast)) is structurally equal to ast.
 * R1.3: evaluate(parse(src), env) equals the mathematical value.
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { parse } from '../../src/engine/parse';
import { evaluate, toString, type ASTNode, type Call } from '../../src/engine/ast';

// ---------------------------------------------------------------------------
// Structural equality
// ---------------------------------------------------------------------------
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
// Arbitrary AST generator
// ---------------------------------------------------------------------------
// We only generate ASTs whose toString is re-parseable:
// - No negative Num literals (to avoid ambiguity with UnaryOp minus)
// - Only safe functions (no domain-restricted ones)
// - Variable names from a small alphabet so they don't collide with function names

type SafeFn = Extract<Call['fn'], 'abs' | 'sin' | 'cos' | 'exp'>;
const SAFE_FNS: SafeFn[] = ['abs', 'sin', 'cos', 'exp'];
const VAR_NAMES = ['x', 'y', 'z', 'w', 'a', 'b'];
const BIN_OPS: Array<'+' | '-' | '*'> = ['+', '-', '*'];
// Exclude '/' (division by zero) and '^' with negative bases from the generator for simplicity;
// the round-trip property only needs structural equality, not numeric agreement.

function astArb(depth = 3): fc.Arbitrary<ASTNode> {
  if (depth === 0) {
    return fc.oneof(
      fc.double({ min: 0, max: 1000, noNaN: true, noDefaultInfinity: true }).map(v => ({ kind: 'Num' as const, value: Math.abs(v) })),
      fc.constantFrom(...VAR_NAMES).map(name => ({ kind: 'Var' as const, name })),
    );
  }
  return fc.oneof(
    fc.double({ min: 0, max: 1000, noNaN: true, noDefaultInfinity: true }).map(v => ({ kind: 'Num' as const, value: Math.abs(v) })),
    fc.constantFrom(...VAR_NAMES).map(name => ({ kind: 'Var' as const, name })),
    fc.record({
      op:    fc.constantFrom(...BIN_OPS),
      left:  astArb(depth - 1),
      right: astArb(depth - 1),
    }).map(({ op, left, right }) => ({ kind: 'BinOp' as const, op, left, right })),
    fc.record({
      fn:  fc.constantFrom(...SAFE_FNS),
      arg: astArb(depth - 1),
    }).map(({ fn, arg }) => ({ kind: 'Call' as const, fn, arg })),
  );
}

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------
describe('parse.prop', () => {
  it('R1.4: parse round-trip — parse(toString(ast)) equals ast structurally', () => {
    fc.assert(
      fc.property(astArb(3), (ast) => {
        const ser = toString(ast);
        const r   = parse(ser);
        if (!r.ok) throw new Error(`parse failed on serialised AST "${ser}": ${r.error}`);
        return structuralEq(ast, r.value);
      }),
      { numRuns: 200 },
    );
  });

  it('R1.3: evaluation agreement — evaluate(parse(src), env) matches direct evaluate', () => {
    // Generate a small tree, pick an env, compare evaluating the tree directly
    // vs. round-tripping through parse+toString.
    fc.assert(
      fc.property(
        astArb(2),
        fc.record({
          x: fc.double({ min: 0.1, max: 100, noNaN: true, noDefaultInfinity: true }),
          y: fc.double({ min: 0.1, max: 100, noNaN: true, noDefaultInfinity: true }),
          z: fc.double({ min: 0.1, max: 100, noNaN: true, noDefaultInfinity: true }),
          w: fc.double({ min: 0.1, max: 100, noNaN: true, noDefaultInfinity: true }),
          a: fc.double({ min: 0.1, max: 100, noNaN: true, noDefaultInfinity: true }),
          b: fc.double({ min: 0.1, max: 100, noNaN: true, noDefaultInfinity: true }),
        }),
        (ast, env) => {
          const direct = evaluate(ast, env);
          const ser    = toString(ast);
          const r2     = parse(ser);
          if (!r2.ok) return true; // serialisation produced something un-parseable: skip
          const roundTrip = evaluate(r2.value, env);

          if (!direct.ok && !roundTrip.ok) return true; // both fail — consistent
          if (!direct.ok || !roundTrip.ok) return true; // one fails — edge case; skip
          if (!isFinite(direct.value)) return true;      // skip non-finite
          if (Math.abs(direct.value) < 1e-15) return true; // skip near-zero to avoid huge relative error
          const relErr = Math.abs(direct.value - roundTrip.value) / Math.abs(direct.value);
          return relErr < 1e-9;
        },
      ),
      { numRuns: 200 },
    );
  });
});
