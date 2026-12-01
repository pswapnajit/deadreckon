/**
 * Functional scales: the bijection between a variable's value and its height (mm).
 *
 * Every scale is built from a transform u(v) that is strictly monotone over the domain
 * (increasing OR decreasing). With lo = min u and hi = max u over the domain:
 *
 *     position(v) = modulus * (u(v) - lo),   modulus = heightMm / (hi - lo) > 0
 *
 * so every scale spans exactly [0, heightMm]. A decreasing transform simply runs
 * top-to-bottom: small values sit high on the sheet.
 *
 * Invariant (R3.1): value(position(v)) === v within 1e-9 relative error.
 * Invariant (R3.2): position is strictly monotone (either direction) over the domain.
 */

import type { Result } from './ast';
import { evaluate } from './ast';
import type { Term } from './separate';
import { bisect } from './read';

export type ScaleFunction = {
  domainMin: number;
  domainMax: number;
  rangeMin:  number;   // position(domainMin), mm
  rangeMax:  number;   // position(domainMax), mm
  /** Modulus: mm per unit of the transformed value u. Always > 0. */
  modulus:   number;
  /** min of u over the domain (u at position 0). */
  lo:        number;
  /** true when position grows with value. */
  increasing: boolean;
  /** The transformed value u(v) that this scale plots linearly. */
  transform(v: number): Result<number>;
  position(v: number): Result<number>;
  value(mm: number): Result<number>;
};

const SAMPLES = 64;

/**
 * Builds a scale from a raw transform u(v) over [vMin, vMax].
 * `modulus` defaults to the one that makes the scale exactly `heightMm` tall.
 */
export function scaleFromTransform(
  name: string,
  u: (v: number) => Result<number>,
  vMin: number,
  vMax: number,
  heightMm: number,
  opts: { modulus?: number; offsetMm?: number } = {},
): Result<ScaleFunction> {
  if (!(vMin < vMax)) {
    return { ok: false, error: `The range for '${name}' must have its minimum below its maximum.` };
  }
  // Sample to prove strict monotonicity and find the transform's extent.
  const us: number[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const v = vMin + ((vMax - vMin) * i) / SAMPLES;
    const r = u(v);
    if (!r.ok) return { ok: false, error: `'${name}' cannot be drawn at ${fmt(v)}: ${r.error}` };
    if (!Number.isFinite(r.value)) return { ok: false, error: `'${name}' is not finite at ${fmt(v)}.` };
    us.push(r.value);
  }
  const increasing = us[SAMPLES]! > us[0]!;
  for (let i = 1; i < us.length; i++) {
    const d = us[i]! - us[i - 1]!;
    if (d === 0 || (d > 0) !== increasing) {
      return {
        ok: false,
        error: `'${name}' is not one-to-one between ${fmt(vMin)} and ${fmt(vMax)}, so it cannot be read off a straight scale. Narrow its range so it only rises or only falls.`,
      };
    }
  }
  const uLo = Math.min(us[0]!, us[SAMPLES]!);
  const hi = Math.max(us[0]!, us[SAMPLES]!);
  // A shortened scale (smaller modulus) sits offsetMm above the foot. Folding the offset into
  // lo keeps position = modulus * (u - lo), so pivots and the answer scale combine unchanged.
  const modulus = opts.modulus ?? heightMm / (hi - uLo);
  const offsetMm = opts.offsetMm ?? 0;
  const lo = uLo - offsetMm / modulus;
  const posLo = offsetMm;
  const posHi = offsetMm + modulus * (hi - uLo);

  const tol = 1e-9 * Math.max(Math.abs(vMin), Math.abs(vMax), 1);

  function position(v: number): Result<number> {
    if (v < vMin - tol || v > vMax + tol) {
      return { ok: false, error: `${fmt(v)} is outside the range ${fmt(vMin)} to ${fmt(vMax)} for '${name}'.` };
    }
    const r = u(Math.min(vMax, Math.max(vMin, v)));
    if (!r.ok) return r;
    return { ok: true, value: modulus * (r.value - lo) };
  }

  function value(mm: number): Result<number> {
    const slack = 1e-9 * heightMm + 1e-12;
    if (mm < posLo - slack || mm > posHi + slack) {
      return { ok: false, error: `That point is off the '${name}' scale.` };
    }
    const target = lo + Math.min(posHi, Math.max(posLo, mm)) / modulus;
    return bisect((v) => {
      const r = u(v);
      return r.ok ? r.value - target : NaN;
    }, vMin, vMax);
  }

  const p0 = position(vMin);
  const p1 = position(vMax);
  if (!p0.ok) return p0;
  if (!p1.ok) return p1;

  return {
    ok: true,
    value: {
      domainMin: vMin, domainMax: vMax,
      rangeMin: p0.value, rangeMax: p1.value,
      modulus, lo, increasing,
      transform: u, position, value,
    },
  };
}

/**
 * Builds a ScaleFunction for a single term f(x) over [xMin, xMax], fitted to [0, heightMm].
 * 'sum': u = f(x). 'product': u = ln f(x) (f must stay strictly positive).
 */
export function buildScale(
  term: Term,
  xMin: number,
  xMax: number,
  heightMm: number,
  kind: 'sum' | 'product',
  opts: { modulus?: number; offsetMm?: number } = {},
): Result<ScaleFunction> {
  if (term.variable === 'const') {
    return { ok: false, error: `Cannot build a scale for a constant term.` };
  }
  const name = term.variable;
  const u = (x: number): Result<number> => {
    const r = evaluate(term.node, { [name]: x });
    if (!r.ok) return r;
    if (kind === 'product') {
      if (r.value <= 0) return { ok: false, error: `it must stay above zero to use a log scale.` };
      return { ok: true, value: Math.log(r.value) };
    }
    return r;
  };
  return scaleFromTransform(name, u, xMin, xMax, heightMm, opts);
}

function fmt(v: number): string {
  return Number.isInteger(v) ? String(v) : String(parseFloat(v.toPrecision(6)));
}
