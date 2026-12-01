/**
 * Separability analysis: ASTNode → SeparableForm.
 * Tries additive separation first, then multiplicative.
 *
 * Invariant (R2.1): sum of evaluated terms equals evaluate(originalRhs, env)
 * within 1e-9 relative error for any in-range env.
 */

import { type ASTNode, type Result, evaluate, variables, toString } from './ast';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A single term in the separable decomposition.
 * variable is 'const' for pure-constant sub-expressions.
 */
export type Term = {
  variable: string | 'const';
  node: ASTNode;
};

/**
 * The result of separating a formula RHS.
 * kind 'sum':     f_out(z) = term_1(x1) + term_2(x2) + ... + constant
 * kind 'product': f_out(z) = k * g1(x1) * g2(x2) * ...
 *   represented additively as ln(g1) + ln(g2) + ... + ln(k)
 *   constant stores ln(k).
 */
export type SeparableForm = {
  kind: 'sum' | 'product';
  outputVar: string;
  terms: Term[];     // one entry per input variable (excludes the pure constant)
  constant: number;  // additive constant c, or ln(k) for product
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Attempts to decompose the RHS of a formula into a SeparableForm.
 *
 * Strategy:
 *  1. Try additive separation — collect top-level +/- terms; each touches at most one variable.
 *  2. Try multiplicative separation — collect top-level * / factors; each touches at most one
 *     variable and is strictly positive over the given ranges.
 *  3. Otherwise return { ok: false, error }.
 *
 * Invariant (R2.1): evaluating each term and summing agrees with the original RHS.
 */
export function separate(
  rhs: ASTNode,
  outputVar: string,
  ranges: Record<string, [number, number]>,
): Result<SeparableForm> {
  const addResult = tryAdditive(rhs, outputVar);
  if (addResult.ok) return addResult;

  const mulResult = tryMultiplicative(rhs, outputVar, ranges);
  if (mulResult.ok) return mulResult;

  return {
    ok: false,
    error: `The expression '${toString(rhs)}' cannot be separated into single-variable terms. ` +
           `${addResult.error} If you intended a product form, check that all factors are strictly positive and involve only one variable each.`,
  };
}

// ---------------------------------------------------------------------------
// Additive separation
// ---------------------------------------------------------------------------

type SignedTerm = { sign: 1 | -1; node: ASTNode };

/** Flatten a tree at top-level +/- into signed sub-expressions. */
function flattenAdditive(node: ASTNode): SignedTerm[] {
  if (node.kind === 'BinOp' && (node.op === '+' || node.op === '-')) {
    const left  = flattenAdditive(node.left);
    const right = flattenAdditive(node.right);
    if (node.op === '-') {
      // Negate all right-side terms
      return [...left, ...right.map(t => ({ sign: (-t.sign) as 1 | -1, node: t.node }))];
    }
    return [...left, ...right];
  }
  return [{ sign: 1, node }];
}

/** Wrap a node with a sign into a proper ASTNode. */
function applySign(node: ASTNode, sign: 1 | -1): ASTNode {
  if (sign === 1) return node;
  return { kind: 'UnaryOp', op: '-', operand: node };
}

function tryAdditive(rhs: ASTNode, outputVar: string): Result<SeparableForm> {
  const flat = flattenAdditive(rhs);

  // Map variable → list of signed nodes
  const byVar = new Map<string | 'const', ASTNode[]>();

  for (const { sign, node } of flat) {
    const vars = variables(node);
    if (vars.size > 1) {
      return {
        ok: false,
        error: `The sub-expression '${toString(node)}' mixes variables '${[...vars].join("', '")}' and cannot be separated. Rewrite as separate terms.`,
      };
    }
    const key: string = vars.size === 0 ? 'const' : [...vars][0]!;
    if (!byVar.has(key)) byVar.set(key, []);
    byVar.get(key)!.push(applySign(node, sign));
  }

  // Evaluate the constant part numerically
  let constant = 0;
  const constNodes = byVar.get('const') ?? [];
  for (const cn of constNodes) {
    const r = evaluate(cn, {});
    if (!r.ok) return { ok: false, error: `Could not evaluate constant sub-expression '${toString(cn)}': ${r.error}` };
    constant += r.value;
  }
  byVar.delete('const');

  if (byVar.size === 0) {
    return { ok: false, error: `The expression '${toString(rhs)}' has no variable terms; it is a constant.` };
  }

  // Build terms — combine multiple nodes for the same variable into a sum
  const terms: Term[] = [];
  for (const [varName, nodes] of byVar) {
    let combined: ASTNode = nodes[0]!;
    for (let i = 1; i < nodes.length; i++) {
      combined = { kind: 'BinOp', op: '+', left: combined, right: nodes[i]! };
    }
    terms.push({ variable: varName, node: combined });
  }

  return { ok: true, value: { kind: 'sum', outputVar, terms, constant } };
}

// ---------------------------------------------------------------------------
// Multiplicative separation
// ---------------------------------------------------------------------------

type SignedFactor = { reciprocal: boolean; node: ASTNode };

/** Flatten a tree at top-level * / into factors. */
function flattenMultiplicative(node: ASTNode): SignedFactor[] {
  if (node.kind === 'BinOp' && node.op === '*') {
    return [...flattenMultiplicative(node.left), ...flattenMultiplicative(node.right)];
  }
  if (node.kind === 'BinOp' && node.op === '/') {
    return [
      ...flattenMultiplicative(node.left),
      ...flattenMultiplicative(node.right).map(f => ({ reciprocal: !f.reciprocal, node: f.node })),
    ];
  }
  return [{ reciprocal: false, node }];
}

/** Sample a factor at 100 points to verify strict positivity. */
function isStrictlyPositive(node: ASTNode, varName: string, range: [number, number]): boolean {
  const [lo, hi] = range;
  const N = 100;
  for (let i = 0; i <= N; i++) {
    const v = lo + (hi - lo) * (i / N);
    const r = evaluate(node, { [varName]: v });
    if (!r.ok || r.value <= 0) return false;
  }
  return true;
}

function tryMultiplicative(
  rhs: ASTNode,
  outputVar: string,
  ranges: Record<string, [number, number]>,
): Result<SeparableForm> {
  const flat = flattenMultiplicative(rhs);

  // Each factor must touch at most one variable
  const byVar = new Map<string | 'const', Array<{ reciprocal: boolean; node: ASTNode }>>();

  for (const factor of flat) {
    const vars = variables(factor.node);
    if (vars.size > 1) {
      return {
        ok: false,
        error: `The factor '${toString(factor.node)}' mixes variables '${[...vars].join("', '")}' and cannot be separated. Rewrite as separate factors.`,
      };
    }
    const key: string = vars.size === 0 ? 'const' : [...vars][0]!;
    if (!byVar.has(key)) byVar.set(key, []);
    byVar.get(key)!.push(factor);
  }

  if (byVar.size === 0) {
    return { ok: false, error: `The expression '${toString(rhs)}' has no variable factors; it is a constant.` };
  }

  // Verify strict positivity of each variable factor over its range
  for (const [varName, factors] of byVar) {
    if (varName === 'const') continue;
    const range = ranges[varName];
    if (!range) {
      return { ok: false, error: `No range provided for variable '${varName}'. Provide [min, max] to verify strict positivity.` };
    }
    for (const { node, reciprocal } of factors) {
      // Check the factor (or its reciprocal) is strictly positive
      const checkNode: ASTNode = reciprocal
        ? { kind: 'BinOp', op: '/', left: { kind: 'Num', value: 1 }, right: node }
        : node;
      if (!isStrictlyPositive(checkNode, varName, range)) {
        return {
          ok: false,
          error: `Factor '${toString(checkNode)}' is not strictly positive over [${range[0]}, ${range[1]}] for '${varName}'. Multiplicative separation requires all factors to be positive.`,
        };
      }
    }
  }

  // Evaluate the constant part: product of constant factors
  let lnConstant = 0;
  const constFactors = byVar.get('const') ?? [];
  for (const { node, reciprocal } of constFactors) {
    const r = evaluate(node, {});
    if (!r.ok) return { ok: false, error: `Could not evaluate constant factor '${toString(node)}': ${r.error}` };
    if (r.value <= 0) {
      return { ok: false, error: `Constant factor '${toString(node)}' evaluates to ${r.value}, which is not strictly positive. Multiplicative separation requires all factors to be positive.` };
    }
    lnConstant += reciprocal ? -Math.log(r.value) : Math.log(r.value);
  }
  byVar.delete('const');

  if (byVar.size === 0) {
    return { ok: false, error: `The expression '${toString(rhs)}' has no variable factors.` };
  }

  // Build terms: ln of combined factor expression for each variable
  const terms: Term[] = [];
  for (const [varName, factors] of byVar) {
    // Combine multiple factors for same variable into a product
    let combined: ASTNode = factors[0]!.reciprocal
      ? { kind: 'BinOp', op: '/', left: { kind: 'Num', value: 1 }, right: factors[0]!.node }
      : factors[0]!.node;
    for (let i = 1; i < factors.length; i++) {
      const f = factors[i]!;
      const fNode: ASTNode = f.reciprocal
        ? { kind: 'BinOp', op: '/', left: { kind: 'Num', value: 1 }, right: f.node }
        : f.node;
      combined = { kind: 'BinOp', op: '*', left: combined, right: fNode };
    }
    // Wrap in ln for the additive log form
    const lnNode: ASTNode = { kind: 'Call', fn: 'ln', arg: combined };
    terms.push({ variable: varName, node: lnNode });
  }

  return { ok: true, value: { kind: 'product', outputVar, terms, constant: lnConstant } };
}
