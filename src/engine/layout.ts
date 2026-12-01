/**
 * Nomogram geometry layout.
 *
 * Takes a SeparableForm, per-variable ranges, and a paper size; assembles the
 * complete NomogramGeometry describing every scale position in millimetres.
 *
 * Two-input geometry (from nomography.md):
 *   m1 = H / (f1_max - f1_min)
 *   m2 = H / (f2_max - f2_min)
 *   x-scale at x=0, y-scale at x=D, output at x = D*m1/(m1+m2)
 *   output modulus = m1*m2/(m1+m2)
 *
 * Invariant (R5.1): for every (x,y) in range, the line through the x-scale point
 *   and the y-scale point crosses the output scale at formula(x,y) within 1e-9.
 * Invariant (R9.1): every column xMm and computed y-position is within paper margins.
 */

import type { Result } from './ast';
import { evaluate } from './ast';
import type { SeparableForm, Term } from './separate';
import { buildScale, type ScaleFunction } from './scales';
import { generateTicks, type TickSet } from './ticks';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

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
};

export type NomogramGeometry = {
  paper:            PaperDimensions;
  columns:          ScaleColumn[];
  pivotLines:       PivotLine[];
  drawingOriginMm:  { x: number; y: number };
  drawingHeightMm:  number;
};

// ---------------------------------------------------------------------------
// Paper dimensions
// ---------------------------------------------------------------------------

const PAPER: Record<PaperSize, PaperDimensions> = {
  A4:     { widthMm: 210,   heightMm: 297,   marginMm: 12, titleBlockMm: 50 },
  Letter: { widthMm: 215.9, heightMm: 279.4, marginMm: 12, titleBlockMm: 50 },
};

// ---------------------------------------------------------------------------
// layout
// ---------------------------------------------------------------------------

/**
 * Lays out a collinear parallel-scale nomogram for the given separable form.
 *
 * Invariant (R5.1): collinearity holds for every in-range input pair.
 * Invariant (R9.1): all column xMm and y-positions are within paper margins.
 */
export function layout(
  form: SeparableForm,
  ranges: Record<string, [number, number]>,
  paper: PaperSize,
): Result<NomogramGeometry> {
  const paperDims = PAPER[paper];
  const { marginMm, titleBlockMm, widthMm, heightMm } = paperDims;

  const drawingH = heightMm - 2 * marginMm - titleBlockMm;
  if (drawingH <= 0) {
    return { ok: false, error: `Paper '${paper}' is too small to fit any drawing area.` };
  }

  const usableW = widthMm - 2 * marginMm;

  const { terms, outputVar, kind, constant } = form;

  if (terms.length === 0) {
    return { ok: false, error: `The formula has no variable terms; it is a constant and cannot be drawn as a nomogram.` };
  }

  // Build ScaleFunctions for each input term.
  // For additive form: the term node is f_i(x_i); buildScale with kind='sum'.
  // For multiplicative form: the term node is ln(g_i(x_i)), already in additive log-space;
  //   use kind='sum' because the ln is already embedded in the node.
  const inputScales: Array<{ term: Term; scale: ScaleFunction; varName: string; range: [number, number] }> = [];
  for (const term of terms) {
    if (term.variable === 'const') continue;
    const range = ranges[term.variable];
    if (!range) {
      return { ok: false, error: `No range provided for variable '${term.variable}'.` };
    }
    const sr = buildScale(term, range[0], range[1], drawingH, 'sum');
    if (!sr.ok) return sr;
    inputScales.push({ term, scale: sr.value, varName: term.variable, range });
  }

  if (inputScales.length < 2) {
    return { ok: false, error: `A nomogram requires at least two input variables; only ${inputScales.length} found.` };
  }

  // Determine output variable range.
  const outputRange = computeOutputRange(form, inputScales);
  if (!outputRange.ok) return outputRange;

  const [zMin, zMax] = outputRange.value;

  // D = inter-column spacing so all stages fit in usable width.
  // With N input variables there are (N-1) stages, each D mm wide.
  const nStages = inputScales.length - 1;
  const D = usableW / nStages;
  if (D < 10) {
    return {
      ok: false,
      error: `A ${inputScales.length}-input nomogram needs at least ${nStages * 10} mm of usable width; paper provides ${Math.round(usableW)} mm. Try a larger paper size.`,
    };
  }

  const columns:    ScaleColumn[] = [];
  const pivotLines: PivotLine[]   = [];

  // We walk through input scales pairwise.
  // leftScale tracks the current left column of the active stage.
  const firstInput = inputScales[0]!;

  const ticks0R = generateTicks(firstInput.scale);
  if (!ticks0R.ok) return ticks0R;
  columns.push({
    xMm: 0,
    scale: firstInput.scale,
    ticks: ticks0R.value,
    variable: firstInput.varName,
    label: firstInput.varName,
  });

  let leftXMm = 0;
  let leftScale = firstInput.scale;

  for (let i = 1; i < inputScales.length; i++) {
    const rightInput = inputScales[i]!;
    const m1 = leftScale.modulus;
    const m2 = rightInput.scale.modulus;

    // Output/pivot x-position within this stage
    const pivotX = leftXMm + D * m1 / (m1 + m2);
    const rightX  = leftXMm + D;

    if (i < inputScales.length - 1) {
      // Intermediate stage: add right input, record pivot line, pivot becomes left for next stage.

      const ticksRI = generateTicks(rightInput.scale);
      if (!ticksRI.ok) return ticksRI;
      columns.push({
        xMm: rightX,
        scale: rightInput.scale,
        ticks: ticksRI.value,
        variable: rightInput.varName,
        label: rightInput.varName,
      });

      pivotLines.push({ xMm: pivotX, yMinMm: 0, yMaxMm: drawingH });

      // Build the pivot scale.
      // The pivot represents the intermediate sum t = f_1 + f_2.
      // Its range: t_min = f1_min + f2_min = 0+0 = 0 (scales start at 0 by construction)
      //            t_max = H/m1 + H/m2
      // Its modulus = m1*m2/(m1+m2).
      const pivotResult = buildPivotScale(leftScale, rightInput.scale, drawingH);
      if (!pivotResult.ok) return pivotResult;

      leftXMm  = pivotX;
      leftScale = pivotResult.value;
    } else {
      // Last stage: the pivot IS the output scale.

      const ticksRI = generateTicks(rightInput.scale);
      if (!ticksRI.ok) return ticksRI;
      columns.push({
        xMm: rightX,
        scale: rightInput.scale,
        ticks: ticksRI.value,
        variable: rightInput.varName,
        label: rightInput.varName,
      });

      // Build output scale over [zMin, zMax] (or ln-space for product).
      const outputScaleResult = buildOutputScale(form, zMin, zMax, drawingH);
      if (!outputScaleResult.ok) return outputScaleResult;
      const outputScale = outputScaleResult.value;

      const ticksOut = generateTicks(outputScale);
      if (!ticksOut.ok) return ticksOut;
      columns.push({
        xMm: pivotX,
        scale: outputScale,
        ticks: ticksOut.value,
        variable: 'output',
        label: outputVar,
      });
    }
  }

  // Check all column xMm values are within usable width
  for (const col of columns) {
    if (col.xMm < -1e-6 || col.xMm > usableW + 1e-6) {
      return {
        ok: false,
        error: `Column for '${col.variable}' at x=${col.xMm.toFixed(1)} mm exceeds the usable width of ${usableW.toFixed(1)} mm.`,
      };
    }
  }

  return {
    ok: true,
    value: {
      paper: paperDims,
      columns,
      pivotLines,
      drawingOriginMm: { x: marginMm, y: marginMm + titleBlockMm },
      drawingHeightMm: drawingH,
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Compute [zMin, zMax] by evaluating each term at its domain extremes and summing.
 * For additive: z = sum_i(f_i(x_i)) + constant.
 * For multiplicative (terms are ln-nodes): ln(z) = sum_i(term_i) + constant → z = exp(...).
 */
function computeOutputRange(
  form: SeparableForm,
  inputScales: Array<{ term: Term; scale: ScaleFunction; varName: string; range: [number, number] }>,
): Result<[number, number]> {
  const N = 20; // samples per variable
  let lMin = Infinity, lMax = -Infinity;

  function sample(idx: number, sumSoFar: number) {
    if (idx === inputScales.length) {
      const val = sumSoFar + form.constant;
      if (val < lMin) lMin = val;
      if (val > lMax) lMax = val;
      return;
    }
    const { term, varName, range } = inputScales[idx]!;
    const [lo, hi] = range;
    for (let i = 0; i <= N; i++) {
      const v = lo + (hi - lo) * (i / N);
      const r = evaluate(term.node, { [varName]: v });
      if (r.ok && isFinite(r.value)) {
        sample(idx + 1, sumSoFar + r.value);
      }
    }
  }
  sample(0, 0);

  if (!isFinite(lMin) || !isFinite(lMax)) {
    return { ok: false, error: `Could not determine the output range; check the input ranges and formula.` };
  }
  if (Math.abs(lMax - lMin) < 1e-12) {
    return { ok: false, error: `The output variable has zero range over the given input ranges; the formula produces a constant output.` };
  }

  if (form.kind === 'product') {
    return { ok: true, value: [Math.exp(lMin), Math.exp(lMax)] };
  }
  return { ok: true, value: [lMin, lMax] };
}

/**
 * Build the output ScaleFunction over [zMin, zMax].
 * Additive: f(z) = z.
 * Multiplicative: f(z) = ln(z), so we use kind='product' in buildScale to apply ln.
 */
function buildOutputScale(
  form: SeparableForm,
  zMin: number,
  zMax: number,
  drawingH: number,
): Result<ScaleFunction> {
  const outputTerm: Term = {
    variable: form.outputVar,
    node: { kind: 'Var', name: form.outputVar },
  };
  return buildScale(outputTerm, zMin, zMax, drawingH, form.kind);
}

/**
 * Build a ScaleFunction for the intermediate pivot of a two-input stage.
 *
 * The pivot represents the running sum t = f_left + f_right (in log space for product).
 * Its modulus = m1*m2/(m1+m2) where m1, m2 are the two input scale moduli.
 * Its domain is [0, H/m1 + H/m2] (the sum range in transformed space).
 * Its physical height = drawingH (by the two-input geometry construction).
 */
function buildPivotScale(
  leftScale: ScaleFunction,
  rightScale: ScaleFunction,
  drawingH: number,
): Result<ScaleFunction> {
  const m1     = leftScale.modulus;
  const m2     = rightScale.modulus;
  const mPivot = m1 * m2 / (m1 + m2);

  // t ranges from 0 to wSpan = H/m1 + H/m2 in transformed units
  const wSpan = drawingH / m1 + drawingH / m2;

  // The pivot physical height: mPivot * wSpan = m1*m2/(m1+m2) * (H/m1 + H/m2)
  //   = H * m2/(m1+m2) + H * m1/(m1+m2) = H ✓
  const pivotTerm: Term = {
    variable: '__pivot__',
    node: { kind: 'Var', name: '__pivot__' },
  };
  return buildScale(pivotTerm, 0, wSpan, drawingH, 'sum');
}
