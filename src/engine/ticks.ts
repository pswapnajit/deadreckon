/**
 * Tick and label generation on non-linear (functional) scales.
 *
 * Nice steps are {1, 2, 5} x 10^k. A scale is refined recursively: inside each interval
 * we try every nice sub-step of the parent step and keep the finest one whose ticks stay
 * far enough apart *in that interval* at the printed size:
 *
 *   labelled major >= 7 mm, mid >= 2.5 mm, minor >= 1 mm  (see nomography.md)
 *
 * So a log scale gets 1, 2, 3 ... labels where a decade is roomy and only 10, 100 where
 * it is cramped, which is how hand-drawn nomograms were made.
 *
 * Invariant (R4.4): tick positions are distinct and strictly ordered by value.
 * Invariant (R4.5): labelled ticks are at least 7 mm apart.
 */

import type { Result } from './ast';
import type { ScaleFunction } from './scales';

export type Tick = {
  value:      number;
  positionMm: number;
  label:      string | null;
  level:      'major' | 'mid' | 'minor';
};

export type TickSet = {
  ticks: Tick[];
  endsLabelled: boolean;
};

export const MIN_MINOR_SPACING_MM = 1.0;
export const MIN_MID_SPACING_MM   = 2.5;
export const MIN_LABEL_SPACING_MM = 7.0;
const MAX_TICKS = 600;

type Level = Tick['level'];
const RANK: Record<Level, number> = { minor: 0, mid: 1, major: 2 };

/** Nice steps that evenly divide `step` (finest first). */
function subSteps(step: number): number[] {
  const e = Math.floor(Math.log10(step) + 1e-9);
  const m = Math.round(step / 10 ** e);
  const p = (k: number) => 10 ** k;
  // 1 -> 0.5, 0.2, 0.1 ; 2 -> 1, 0.5(?no: 2/0.5=4 ok), 0.2 ; 5 -> 1, 0.5
  const subs =
    m === 1 ? [0.1 * p(e), 0.2 * p(e), 0.5 * p(e)]
    : m === 2 ? [0.1 * p(e), 0.2 * p(e), 0.5 * p(e), 1 * p(e)]
    : [0.1 * p(e), 0.5 * p(e), 1 * p(e)];
  return subs.map(clean);
}

function clean(v: number): number {
  return v === 0 ? 0 : parseFloat(v.toPrecision(12));
}

/** Coarsest nice step with at least two multiples inside [a, b]. */
function topStep(a: number, b: number): number {
  let e = Math.ceil(Math.log10(Math.max(Math.abs(a), Math.abs(b)))) + 1;
  for (; e > -30; e--) {
    for (const m of [5, 2, 1]) {
      const s = clean(m * 10 ** e);
      if (multiples(a, b, s).length >= 2) return s;
    }
  }
  return b - a;
}

/** Multiples of `step` strictly inside (a, b) plus on the closed ends. */
function multiples(a: number, b: number, step: number): number[] {
  const out: number[] = [];
  const first = Math.ceil(a / step - 1e-9);
  const last = Math.floor(b / step + 1e-9);
  if (last - first > MAX_TICKS) return [];
  for (let k = first; k <= last; k++) out.push(clean(k * step));
  return out;
}

export function generateTicks(
  scale: ScaleFunction,
  opts: { labelEnds?: boolean } = {},
): Result<TickSet> {
  const { domainMin: a, domainMax: b } = scale;
  if (!(b > a)) return { ok: false, error: `Scale domain has zero span; cannot draw ticks.` };

  const pos = (v: number): number => {
    const r = scale.position(v);
    return r.ok ? r.value : NaN;
  };
  const marks = new Map<number, Level>();
  const mark = (v: number, level: Level) => {
    const prev = marks.get(v);
    if (prev === undefined || RANK[level] > RANK[prev]) marks.set(v, level);
  };

  /** Smallest gap in mm between consecutive points of `vals` (with the interval ends). */
  const minGap = (vals: number[]): number => {
    let g = Infinity;
    for (let i = 1; i < vals.length; i++) g = Math.min(g, Math.abs(pos(vals[i]!) - pos(vals[i - 1]!)));
    return g;
  };

  const refine = (lo: number, hi: number, step: number, depth: number) => {
    if (depth > 12 || marks.size > MAX_TICKS) return;
    let split: number | null = null;
    for (const [threshold, level] of [
      [MIN_LABEL_SPACING_MM, 'major'],
      [MIN_MID_SPACING_MM, 'mid'],
      [MIN_MINOR_SPACING_MM, 'minor'],
    ] as const) {
      for (const s of subSteps(step)) {
        const pts = multiples(lo, hi, s);
        if (pts.length < 2) continue;
        if (minGap(pts) >= threshold) {
          for (const v of pts) mark(v, level);
          if (level === 'major' && split === null) split = s;
          break;
        }
      }
    }
    // Keep refining inside the coarsest useful sub-step so cramped parts of the scale can
    // still get finer ticks where they have room.
    const next = split ?? subSteps(step)[subSteps(step).length - 1]!;
    const pts = multiples(lo, hi, next);
    if (pts.length < 2) return;
    const bounds = [lo, ...pts.filter((v) => v > lo && v < hi), hi];
    for (let i = 1; i < bounds.length; i++) {
      const l = bounds[i - 1]!;
      const h = bounds[i]!;
      if (Math.abs(pos(h) - pos(l)) >= 2 * MIN_MINOR_SPACING_MM) refine(l, h, next, depth + 1);
    }
  };

  const top = topStep(a, b);
  const topPts = multiples(a, b, top);
  if (topPts.length >= 2 && minGap(topPts) >= MIN_LABEL_SPACING_MM) for (const v of topPts) mark(v, 'major');
  const bounds = [a, ...topPts.filter((v) => v > a && v < b), b];
  for (let i = 1; i < bounds.length; i++) refine(bounds[i - 1]!, bounds[i]!, top, 0);

  // Order by value, drop anything off the scale.
  let ticks: Tick[] = [...marks.entries()]
    .filter(([v]) => v >= a - 1e-9 * Math.abs(a) && v <= b + 1e-9 * Math.abs(b))
    .map(([value, level]) => ({ value, level, positionMm: pos(value), label: null as string | null }))
    .filter((t) => Number.isFinite(t.positionMm))
    .sort((p, q) => p.value - q.value);

  // Optional end ticks (input ranges are usually round numbers people chose).
  let endsLabelled = false;
  if (opts.labelEnds) {
    for (const v of [a, b]) {
      if (!ticks.some((t) => Math.abs(t.value - v) <= 1e-9 * Math.max(1, Math.abs(v)))) {
        ticks.push({ value: v, level: 'major', positionMm: pos(v), label: null });
      } else {
        const t = ticks.find((t) => Math.abs(t.value - v) <= 1e-9 * Math.max(1, Math.abs(v)))!;
        t.level = 'major';
      }
    }
    ticks.sort((p, q) => p.value - q.value);
  }

  // Thin minor/mid ticks that crowd a neighbour (can happen at refinement seams).
  ticks = thin(ticks);

  // Labels: ends first (if asked), then majors greedily by roundness, 7 mm apart.
  const chosen: Tick[] = [];
  const fits = (t: Tick) => chosen.every((c) => Math.abs(c.positionMm - t.positionMm) >= MIN_LABEL_SPACING_MM - 1e-9);
  if (opts.labelEnds) {
    for (const t of [ticks[0]!, ticks[ticks.length - 1]!]) if (fits(t)) chosen.push(t);
    endsLabelled = chosen.length === 2;
  }
  const majors = ticks.filter((t) => t.level === 'major' && !chosen.includes(t));
  majors.sort((p, q) => roundness(q.value) - roundness(p.value) || p.value - q.value);
  for (const t of majors) if (fits(t)) chosen.push(t);
  for (const t of chosen) t.label = formatLabel(t.value);

  return { ok: true, value: { ticks, endsLabelled } };
}

function thin(ticks: Tick[]): Tick[] {
  const byPos = [...ticks].sort((p, q) => p.positionMm - q.positionMm);
  const keep: Tick[] = [];
  for (const t of byPos) {
    const prev = keep[keep.length - 1];
    if (prev && Math.abs(t.positionMm - prev.positionMm) < MIN_MINOR_SPACING_MM * 0.75) {
      if (RANK[t.level] > RANK[prev.level]) keep[keep.length - 1] = t;
      continue;
    }
    keep.push(t);
  }
  return keep.sort((p, q) => p.value - q.value);
}

/** Higher for rounder numbers: 100 > 50 > 20 > 10 > 5 > 2 > 1 > 0.5 ... */
function roundness(v: number): number {
  if (v === 0) return 1000;
  let score = 0;
  let x = Math.abs(v);
  for (let e = 12; e >= -12; e--) {
    const p = 10 ** e;
    const q = x / p;
    if (Math.abs(q - Math.round(q)) < 1e-9 * Math.max(1, q)) {
      const lead = Math.round(q) % 10;
      score = e * 3 + (lead === 0 || lead === 5 ? 2 : lead === 2 ? 1 : 0);
      break;
    }
  }
  return score;
}

/** Plain decimals for everyday magnitudes; exponent form only for tiny or huge values. */
export function formatLabel(v: number): string {
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-3) return v.toExponential(1).replace('e+', 'e');
  const s = parseFloat(v.toPrecision(10)).toString();
  return s;
}
