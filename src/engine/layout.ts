/**
 * Nomogram geometry layout.
 *
 * Every input scale i plots u_i(x_i) with modulus m_i = H / span_i, so each fills the
 * drawing height H. Stages combine a left scale L (modulus mL, offset loL) with the next
 * input R (m_R, lo_R). The combined value t = L + u_R sits on a line at
 *
 *     x_C = x_L + (x_R - x_L) * mL / (mL + m_R)
 *     y_C(t) = mC * (t - loL - lo_R),   mC = mL * m_R / (mL + m_R)
 *
 * which is collinear with (x_L, y_L) and (x_R, y_R) for every pair of inputs, and is again
 * exactly H tall. Intermediate combined lines are unlabelled pivot lines; the last one is
 * the output scale, labelled in z through f_out(z) = z (sum) or ln z (product).
 *
 * Horizontal spacing is a free choice (any x-stretch keeps lines straight), so for three
 * or more inputs we search stage spacings that keep every line as far apart as possible,
 * then stretch the whole drawing to the usable paper width.
 *
 * Invariant (R5.1): the straightedge through the inputs (via pivots) hits the true output.
 * Invariant (R9.1): every column lies within the paper margins, at least MIN_GAP_MM apart.
 */

import type { Result } from './ast';
import type { SeparableForm } from './separate';
import { buildScale, scaleFromTransform, type ScaleFunction } from './scales';
import { generateTicks, type TickSet } from './ticks';

export type PaperSize = 'A4' | 'Letter';

export type PaperDimensions = {
  widthMm:      number;
  heightMm:     number;
  marginMm:     number;
  titleBlockMm: number;
};

export type ScaleColumn = {
  xMm:      number;
  scale:    ScaleFunction;
  ticks:    TickSet;
  variable: string | 'pivot' | 'output';
  label:    string;
};

export type PivotLine = {
  xMm:    number;
  yMinMm: number;
  yMaxMm: number;
  /** The combined (unlabelled) scale on this pivot line, used for reading. */
  scale:  ScaleFunction;
};

export type NomogramGeometry = {
  paper:            PaperDimensions;
  /** Input columns in formula order, then the output column last. */
  columns:          ScaleColumn[];
  pivotLines:       PivotLine[];
  drawingOriginMm:  { x: number; y: number };
  drawingHeightMm:  number;
  /** Horizontal room the drawing uses (mm), starting at drawingOriginMm.x. */
  drawingWidthMm:   number;
  kind:             'sum' | 'product';
};

export const PAPER: Record<PaperSize, PaperDimensions> = {
  A4:     { widthMm: 210,   heightMm: 297,   marginMm: 12, titleBlockMm: 50 },
  Letter: { widthMm: 215.9, heightMm: 279.4, marginMm: 12, titleBlockMm: 50 },
};

/** Room kept beside the outermost scales for tick labels (mm). */
const LABEL_ROOM_MM = 14;
export const MIN_GAP_MM = 12;
/** Space under the scales for the variable names and units. */
const FOOT_MM = 20;
/**
 * Largest ratio allowed between input moduli. Past it the answer scale would crowd against
 * one input, so the over-tall scale is shortened (and centred), as hand nomographers did.
 */
export const MAX_MODULUS_RATIO = 3;

type Stage = { m: number; lo: number; x: number };

/**
 * Lays out a collinear parallel-scale nomogram for the given separable form.
 */
export function layout(
  form: SeparableForm,
  ranges: Record<string, [number, number]>,
  paper: PaperSize,
): Result<NomogramGeometry> {
  const nIn = form.terms.filter((t) => t.variable !== 'const').length;
  // The title block grows with the legend and reading steps (one more line pair per input).
  const dims = { ...PAPER[paper], titleBlockMm: PAPER[paper].titleBlockMm + 11 * Math.max(0, nIn - 2) };
  const H = dims.heightMm - 2 * dims.marginMm - dims.titleBlockMm - FOOT_MM;
  const W = dims.widthMm - 2 * dims.marginMm - 2 * LABEL_ROOM_MM;

  const inputs: { variable: string; scale: ScaleFunction }[] = [];
  for (const term of form.terms) {
    if (term.variable === 'const') continue;
    const range = ranges[term.variable];
    if (!range) return { ok: false, error: `Give '${term.variable}' a range (lowest and highest value).` };
    const s = buildScale(term, range[0], range[1], H, 'sum');
    if (!s.ok) return s;
    inputs.push({ variable: term.variable, scale: s.value });
  }
  // Balance the moduli: shorten any scale that is far more stretched than the flattest one.
  const mMin = Math.min(...inputs.map((i) => i.scale.modulus));
  for (let k = 0; k < inputs.length; k++) {
    const s = inputs[k]!.scale;
    if (s.modulus <= MAX_MODULUS_RATIO * mMin * (1 + 1e-9)) continue;
    const m = MAX_MODULUS_RATIO * mMin;
    const len = (H * m) / s.modulus;
    const term = form.terms.find((t) => t.variable === inputs[k]!.variable)!;
    const r = ranges[term.variable]!;
    const short = buildScale(term, r[0], r[1], H, 'sum', { modulus: m, offsetMm: (H - len) / 2 });
    if (!short.ok) return short;
    inputs[k] = { variable: inputs[k]!.variable, scale: short.value };
  }
  if (inputs.length < 2) {
    return { ok: false, error: `A nomogram needs at least two inputs; this formula has ${inputs.length}.` };
  }
  if (inputs.length > 5) {
    return { ok: false, error: `DeadReckon draws up to five inputs on one sheet; this formula has ${inputs.length}.` };
  }

  // Which inputs combine first changes the spacing, so try every order (at most 5! = 120).
  type Placement = { inX: number[]; cX: number[] };
  type Plan = { order: typeof inputs; ratios: number[]; combined: { m: number; lo: number }[]; p: Placement; gap: number };
  const minGap = (xs: number[]) => {
    const s = [...xs].sort((p, q) => p - q);
    const span = s[s.length - 1]! - s[0]!;
    let g = Infinity;
    for (let i = 1; i < s.length; i++) g = Math.min(g, s[i]! - s[i - 1]!);
    return (g / span) * W;
  };
  // Distance from each pivot to the next input, in units of the first gap. Negative values
  // put the next input on the left of the pivot.
  const choices = [0.3, 0.4, 0.5, 0.65, 0.8, 1, 1.25, 1.5, 1.8, 2.2, 2.6, 3, -0.5, -1, -1.5, -2.2];
  const coarse = [0.4, 0.65, 1, 1.5, 2.2, 3, -0.6, -1.5];
  const plan = (order: typeof inputs, choices: number[]): Plan | null => {
    // Combination ratios a_k = mL / (mL + mR) do not depend on x, so compute them first.
    const ratios: number[] = [];
    const combined: { m: number; lo: number }[] = [];
    let left = { m: order[0]!.scale.modulus, lo: order[0]!.scale.lo };
    for (let k = 1; k < order.length; k++) {
      const r = order[k]!.scale;
      ratios.push(left.m / (left.m + r.modulus));
      left = { m: (left.m * r.modulus) / (left.m + r.modulus), lo: left.lo + r.lo };
      combined.push(left);
    }
    // Abstract x positions: input0 at 0, input1 at 1, then input k at pivot_{k-1} + d_k.
    const place = (ds: number[]): Placement => {
      const inX = [0, 1];
      const cX: number[] = [ratios[0]!];
      for (let k = 2; k < order.length; k++) {
        const xr = cX[k - 2]! + ds[k - 2]!;
        inX.push(xr);
        cX.push(cX[k - 2]! + (xr - cX[k - 2]!) * ratios[k - 1]!);
      }
      return { inX, cX };
    };
    let best: Placement | null = null;
    let bestGap = -Infinity;
    const nFree = order.length - 2;
    const walk = (ds: number[]) => {
      if (ds.length === nFree) {
        const p = place(ds);
        const g = minGap([...p.inX, ...p.cX]);
        if (g > bestGap) { bestGap = g; best = p; }
        return;
      }
      for (const d of choices) walk([...ds, d]);
    };
    walk([]);
    return best ? { order, ratios, combined, p: best, gap: bestGap } : null;
  };
  const perms = <T,>(xs: T[]): T[][] =>
    xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r]));
  // Keep the formula's own order when it fits comfortably; reorder only to rescue a crowded sheet.
  let bestPlan: Plan | null = plan(inputs, choices);
  if (inputs.length > 2 && (!bestPlan || bestPlan.gap < 1.5 * MIN_GAP_MM)) {
    for (const order of perms(inputs).slice(1)) {
      const pl = plan(order, inputs.length > 4 ? coarse : choices);
      if (pl && (!bestPlan || pl.gap > bestPlan.gap + 1)) bestPlan = pl;
    }
  }
  if (!bestPlan) return { ok: false, error: `Could not fit the scales across the sheet.` };
  inputs.splice(0, inputs.length, ...bestPlan.order);
  const combined = bestPlan.combined;
  const bestGap = bestPlan.gap;
  const best: Placement = bestPlan.p;
  // Shift so the leftmost line sits at abstract 0.
  const xmin = Math.min(...best.inX, ...best.cX);
  const chosen: Placement = { inX: best.inX.map((x) => x - xmin), cX: best.cX.map((x) => x - xmin) };
  if (bestGap < MIN_GAP_MM) {
    return {
      ok: false,
      error: `The scales would sit only ${bestGap.toFixed(0)} mm apart on ${paper}. Use fewer inputs or larger paper.`,
    };
  }

  const xmax = Math.max(...chosen.inX, ...chosen.cX);
  const toMm = (x: number) => LABEL_ROOM_MM + (x / xmax) * W;

  const columns: ScaleColumn[] = [];
  for (let k = 0; k < inputs.length; k++) {
    const t = generateTicks(inputs[k]!.scale, { labelEnds: true });
    if (!t.ok) return t;
    columns.push({
      xMm: toMm(chosen.inX[k]!),
      scale: inputs[k]!.scale,
      ticks: t.value,
      variable: inputs[k]!.variable,
      label: inputs[k]!.variable,
    });
  }

  // Pivot lines carry the running sum t (abstract, unlabelled).
  const pivotLines: PivotLine[] = [];
  for (let k = 0; k < combined.length - 1; k++) {
    const c = combined[k]!;
    const tMin = c.lo;
    const tMax = c.lo + H / c.m;
    const s = scaleFromTransform('pivot', (t) => ({ ok: true, value: t }), tMin, tMax, H);
    if (!s.ok) return s;
    pivotLines.push({ xMm: toMm(chosen.cX[k]!), yMinMm: 0, yMaxMm: H, scale: s.value });
  }

  // Output: f_out(z) = t - constant, so z = t - c (sum) or exp(t - c) (product).
  const last = combined[combined.length - 1]!;
  const tLo = last.lo;
  const tHi = last.lo + H / last.m;
  const fOut = (z: number): Result<number> => {
    if (form.kind === 'sum') return { ok: true, value: z - form.constant };
    if (z <= 0) return { ok: false, error: `the result must be above zero on a log scale.` };
    return { ok: true, value: Math.log(z) - form.constant };
  };
  const zA = form.kind === 'sum' ? tLo + form.constant : Math.exp(tLo + form.constant);
  const zB = form.kind === 'sum' ? tHi + form.constant : Math.exp(tHi + form.constant);
  const out = scaleFromTransform(form.outputVar, fOut, Math.min(zA, zB), Math.max(zA, zB), H);
  if (!out.ok) return out;
  const outTicks = generateTicks(out.value, { labelEnds: false });
  if (!outTicks.ok) return outTicks;
  columns.push({
    xMm: toMm(chosen.cX[chosen.cX.length - 1]!),
    scale: out.value,
    ticks: outTicks.value,
    variable: 'output',
    label: form.outputVar,
  });

  return {
    ok: true,
    value: {
      paper: dims,
      columns,
      pivotLines,
      drawingOriginMm: { x: dims.marginMm, y: dims.marginMm + dims.titleBlockMm },
      drawingHeightMm: H,
      drawingWidthMm: W + 2 * LABEL_ROOM_MM,
      kind: form.kind,
    },
  };
}
