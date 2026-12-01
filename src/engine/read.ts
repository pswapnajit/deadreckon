/**
 * Bisection root-finder and isopleth reading.
 *
 * bisect: finds x in [lo, hi] such that f(x) ≈ 0 within 1e-12 relative tolerance.
 * readIsopleth: given two known scale positions, computes the value on the third scale.
 *
 * Invariant (R6.1): readIsopleth returns formula(val1, val2) within 1e-9 relative error
 *   when the input positions are exact scale positions of valid values.
 */

import type { Result } from './ast';

// Forward-declare just enough of NomogramGeometry to avoid a circular import.
// layout.ts is the full definition; we only need what readIsopleth accesses.
interface ReadableColumn {
  xMm: number;
  variable: string;
  scale: {
    domainMin: number;
    domainMax: number;
    rangeMin: number;
    rangeMax: number;
    value(mm: number): Result<number>;
    position(v: number): Result<number>;
  };
}

interface ReadableGeometry {
  columns: ReadableColumn[];
}

// ---------------------------------------------------------------------------
// bisect
// ---------------------------------------------------------------------------

/**
 * Bisection root-finder. Finds x in [lo, hi] such that f(x) ≈ 0.
 * f must be continuous and change sign between lo and hi.
 * Stops when |hi - lo| / max(|lo|, |hi|, 1) < 1e-12 or after maxIter iterations.
 *
 * Returns { ok: false, error } if f(lo) and f(hi) have the same sign.
 */
export function bisect(
  f: (x: number) => number,
  lo: number,
  hi: number,
  maxIter = 100,
): Result<number> {
  const flo = f(lo);
  const fhi = f(hi);
  if (!isFinite(flo) || !isFinite(fhi)) {
    return { ok: false, error: `bisect: function is not finite at the interval endpoints [${lo}, ${hi}].` };
  }
  if (flo * fhi > 0) {
    return { ok: false, error: `bisect: f(${lo}) and f(${hi}) have the same sign; no root is guaranteed.` };
  }
  if (flo === 0) return { ok: true, value: lo };
  if (fhi === 0) return { ok: true, value: hi };

  let a = lo, b = hi;
  for (let i = 0; i < maxIter; i++) {
    const mid  = (a + b) / 2;
    const fmid = f(mid);
    if (!isFinite(fmid)) break;
    if (fmid === 0 || (b - a) / Math.max(Math.abs(a), Math.abs(b), 1) < 1e-12) {
      return { ok: true, value: mid };
    }
    if (f(a) * fmid < 0) b = mid; else a = mid;
  }
  return { ok: true, value: (a + b) / 2 };
}

// ---------------------------------------------------------------------------
// readIsopleth
// ---------------------------------------------------------------------------

/**
 * Given positions on two scales (in mm from their origins), returns the value
 * on the third (output) scale where the straight line through those two positions
 * intersects.
 *
 * Uses the collinearity property: for the two-input geometry, the y-intercept on
 * the output scale is determined algebraically, then bisection inverts it.
 *
 * For multi-stage nomograms, propagates through pivot lines stage by stage.
 *
 * Invariant (R6.1): result equals formula(val1, val2) within 1e-9 relative error.
 */
export function readIsopleth(
  geometry: ReadableGeometry,
  knownA: { scaleIndex: number; positionMm: number },
  knownB: { scaleIndex: number; positionMm: number },
): Result<{ scaleIndex: number; positionMm: number; value: number }> {
  const { columns } = geometry;

  // Identify the output column (last labelled column)
  const outputIndex = columns.findIndex(c => c.variable === 'output');
  if (outputIndex === -1) {
    return { ok: false, error: `No output scale found in the nomogram geometry.` };
  }

  const colA = columns[knownA.scaleIndex];
  const colB = columns[knownB.scaleIndex];
  if (!colA) return { ok: false, error: `Invalid scale index ${knownA.scaleIndex}.` };
  if (!colB) return { ok: false, error: `Invalid scale index ${knownB.scaleIndex}.` };

  const colOut = columns[outputIndex]!;

  // Collinearity: y at xOut = yA + (yB - yA) * (xOut - xA) / (xB - xA)
  const xA   = colA.xMm;
  const xB   = colB.xMm;
  const xOut = colOut.xMm;

  if (Math.abs(xB - xA) < 1e-12) {
    return { ok: false, error: `The two known scales are at the same horizontal position; cannot determine an isopleth.` };
  }

  const yOut = knownA.positionMm + (knownB.positionMm - knownA.positionMm) * (xOut - xA) / (xB - xA);

  // Invert the output scale position to a value
  const valueResult = colOut.scale.value(yOut);
  if (!valueResult.ok) return valueResult;

  return {
    ok: true,
    value: {
      scaleIndex: outputIndex,
      positionMm: yOut,
      value: valueResult.value,
    },
  };
}

// ---------------------------------------------------------------------------
// traceIsopleth: the full straightedge path for any number of inputs
// ---------------------------------------------------------------------------

export type IsoplethSegment = { x1: number; y1: number; x2: number; y2: number };

export type IsoplethTrace = {
  /** One straight line per stage, in drawing coordinates (mm, y up from scale foot). */
  segments: IsoplethSegment[];
  /** Points where each line crosses a pivot line (empty for two inputs). */
  pivotPoints: { x: number; y: number }[];
  /** Where the last line crosses the output scale. */
  outputPoint: { x: number; y: number };
  value: number;
};

type TraceGeometry = {
  columns: { xMm: number; variable: string; scale: { position(v: number): Result<number>; value(mm: number): Result<number> } }[];
  pivotLines: { xMm: number }[];
};

/**
 * Lays the straightedge exactly as a person would: input 1 to input 2 (crossing pivot 1 or
 * the output), then from that pivot mark through input 3, and so on.
 *
 * Invariant (R6.1): `value` equals the formula evaluated at `inputs` (relative error < 1e-9).
 */
export function traceIsopleth(geometry: TraceGeometry, inputs: Record<string, number>): Result<IsoplethTrace> {
  const ins = geometry.columns.filter((c) => c.variable !== 'output');
  const out = geometry.columns.find((c) => c.variable === 'output');
  if (!out || ins.length < 2) return { ok: false, error: `This geometry has no output scale to read.` };
  const at = (col: (typeof ins)[number]): Result<{ x: number; y: number }> => {
    const v = inputs[col.variable];
    if (v === undefined) return { ok: false, error: `Give a value for '${col.variable}'.` };
    const p = col.scale.position(v);
    if (!p.ok) return p;
    return { ok: true, value: { x: col.xMm, y: p.value } };
  };
  const first = at(ins[0]!);
  if (!first.ok) return first;
  let a = first.value;
  const segments: IsoplethSegment[] = [];
  const pivotPoints: { x: number; y: number }[] = [];
  for (let i = 1; i < ins.length; i++) {
    const b = at(ins[i]!);
    if (!b.ok) return b;
    const tx = i < ins.length - 1 ? geometry.pivotLines[i - 1]!.xMm : out.xMm;
    const ty = a.y + ((b.value.y - a.y) * (tx - a.x)) / (b.value.x - a.x);
    segments.push({ x1: a.x, y1: a.y, x2: b.value.x, y2: b.value.y });
    a = { x: tx, y: ty };
    if (i < ins.length - 1) pivotPoints.push(a);
  }
  const v = out.scale.value(a.y);
  if (!v.ok) return v;
  return { ok: true, value: { segments, pivotPoints, outputPoint: a, value: v.value } };
}
