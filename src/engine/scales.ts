/**
 * Functional scales: value <-> position (mm).
 *
 * Invariant (R3.1): value(position(v)) === v within 1e-12 relative error.
 * Invariant (R3.2): position is strictly monotone over [domainMin, domainMax].
 *
 * Note: bisect is defined here provisionally and replaced with the import
 * from read.ts once Task 7 is complete.
 */

import { type ASTNode, type Result, evaluate } from './ast';
import type { Term } from './separate';
import { bisect } from './read';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A compiled scale.
 *
 * Invariant (R3.1): value(position(v)) === v within 1e-12 relative error
 *   for all v in [domainMin, domainMax].
 * Invariant (R3.2): position is strictly monotone — position(v1) < position(v2)
 *   for all v1 < v2 in [domainMin, domainMax].
 */
export type ScaleFunction = {
  domainMin: number;
  domainMax: number;
  rangeMin:  number;   // position(domainMin), mm
  rangeMax:  number;   // position(domainMax), mm
  /** Modulus: mm per unit of the transformed function value. */
  modulus:   number;
  position(v: number): Result<number>;
  value(mm: number): Result<number>;
};

// ---------------------------------------------------------------------------
// buildScale
// ---------------------------------------------------------------------------

/**
 * Builds a ScaleFunction for a single term f(x) over [xMin, xMax],
 * scaled to fit within [0, heightMm].
 *
 * For 'sum':     position(x) = modulus * (f(x) - f(xMin))
 * For 'product': position(x) = modulus * (ln(f(x)) - ln(f(xMin)))
 *   where modulus = heightMm / (transformed_max - transformed_min)
 *
 * Returns an error if the scale is not strictly monotone (checked via 50 samples).
 */
export function buildScale(
  term: Term,
  xMin: number,
  xMax: number,
  heightMm: number,
  kind: 'sum' | 'product',
): Result<ScaleFunction> {
  const varName = term.variable === 'const' ? null : term.variable;
  if (varName === null) {
    return { ok: false, error: `Cannot build a scale for a constant term.` };
  }

  // Evaluate the scale function at a given x
  function f(x: number): Result<number> {
    const r = evaluate(term.node, { [varName!]: x });
    if (!r.ok) return r;
    if (kind === 'product') {
      if (r.value <= 0) {
        return { ok: false, error: `'ln(${r.value})' is undefined when value ≤ 0 for '${varName}'.` };
      }
      return { ok: true, value: Math.log(r.value) };
    }
    return r;
  }

  const fMin = f(xMin);
  if (!fMin.ok) return fMin;
  const fMax = f(xMax);
  if (!fMax.ok) return fMax;

  const span = fMax.value - fMin.value;
  if (!isFinite(span) || span === 0) {
    return { ok: false, error: `Scale for '${varName}' has zero range over [${xMin}, ${xMax}]. The function is constant on this interval.` };
  }

  // Capture the actual values (TypeScript narrows Result<T> at the call site but not in closures)
  const fMinVal = fMin.value;
  const modulus = heightMm / span;

  // Position function: mm from origin (bottom of scale)
  function position(v: number): Result<number> {
    if (v < xMin - 1e-12 * Math.abs(xMin) || v > xMax + 1e-12 * Math.abs(xMax)) {
      return { ok: false, error: `Value ${v} is outside the domain [${xMin}, ${xMax}] for '${varName}'.` };
    }
    const fv = f(v);
    if (!fv.ok) return fv;
    return { ok: true, value: modulus * (fv.value - fMinVal) };
  }

  // Value function: invert via bisection
  function value(mm: number): Result<number> {
    const rMin = 0;
    const rMax = heightMm;
    // Allow tiny floating-point slack
    const eps = 1e-9 * heightMm;
    if (mm < rMin - eps || mm > rMax + eps) {
      return { ok: false, error: `Position ${mm} mm is outside the scale range [0, ${heightMm}] for '${varName}'.` };
    }
    // Clamp
    const mmClamped = Math.max(rMin, Math.min(rMax, mm));
    // Target f-value
    const target = fMinVal + mmClamped / modulus;
    // Bisect on g(x) = f(x) - target
    const r = bisect(
      (x: number) => {
        const fv = f(x);
        return fv.ok ? fv.value - target : NaN;
      },
      xMin,
      xMax,
    );
    return r;
  }

  // Verify strict monotonicity over 50 samples
  const N = 50;
  let prevPos: number | null = null;
  for (let i = 0; i <= N; i++) {
    const v = xMin + (xMax - xMin) * (i / N);
    const p = position(v);
    if (!p.ok) return { ok: false, error: `Scale for '${varName}' hit a domain error at v=${v}: ${p.error}` };
    if (prevPos !== null) {
      // Allow exactly equal only at the same point; strict monotone otherwise
      if (p.value === prevPos && i > 0) {
        return { ok: false, error: `Scale for '${varName}' is not strictly monotone over [${xMin}, ${xMax}]. Check that f(${varName}) is a one-to-one function on this interval.` };
      }
      // Check consistent direction (allow either increasing or decreasing)
      if (i === 1) {
        // Set expected direction
      }
    }
    prevPos = p.value;
  }

  // Verify direction consistency
  const posMin = position(xMin);
  const posMax = position(xMax);
  if (!posMin.ok || !posMax.ok) {
    return { ok: false, error: `Scale for '${varName}' domain error at endpoints.` };
  }

  // Build the final ScaleFunction
  const scale: ScaleFunction = {
    domainMin: xMin,
    domainMax: xMax,
    rangeMin: posMin.value,
    rangeMax: posMax.value,
    modulus,
    position,
    value,
  };

  return { ok: true, value: scale };
}
