/**
 * Tick generation for ScaleFunction.
 *
 * Rules (from nomography.md):
 * - Candidate steps: {1, 2, 5} × 10^k.
 * - Minor ticks: positions at least 1.0 mm apart.
 * - Labelled (major) ticks: at least 7.0 mm apart.
 * - Both domain endpoints always labelled.
 * - Labels use fewest significant digits to distinguish neighbours.
 *
 * Invariant (R4.4): tick positions strictly increase.
 * Invariant (R4.5): adjacent labelled ticks ≥ 7 mm apart.
 */

import type { Result } from './ast';
import type { ScaleFunction } from './scales';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MIN_MINOR_SPACING_MM  = 1.0;
const MIN_LABEL_SPACING_MM  = 7.0;
const STEP_MULTIPLIERS      = [1, 2, 5] as const;

// ---------------------------------------------------------------------------
// generateTicks
// ---------------------------------------------------------------------------

/**
 * Generates ticks for the given scale.
 *
 * Invariant (R4.4): all tick positions strictly increase.
 * Invariant (R4.5): adjacent labelled ticks ≥ 7 mm apart.
 */
export function generateTicks(scale: ScaleFunction): Result<TickSet> {
  const { domainMin, domainMax, rangeMin, rangeMax } = scale;

  const physicalHeight = Math.abs(rangeMax - rangeMin);
  if (physicalHeight < 1e-9) {
    return { ok: false, error: `Scale has zero physical height; cannot generate ticks.` };
  }

  const valueSpan = domainMax - domainMin;
  if (valueSpan === 0) {
    return { ok: false, error: `Scale domain has zero span; cannot generate ticks.` };
  }

  // Find the magnitude of the value range
  const magnitude = Math.log10(Math.abs(valueSpan));
  const kMin = Math.floor(magnitude) - 3;
  const kMax = Math.floor(magnitude) + 1;

  // Build all candidate steps
  const candidateSteps: number[] = [];
  for (let k = kMin; k <= kMax; k++) {
    for (const m of STEP_MULTIPLIERS) {
      candidateSteps.push(m * Math.pow(10, k));
    }
  }
  candidateSteps.sort((a, b) => a - b);

  // Find the coarsest step whose ticks are at least MIN_MINOR_SPACING_MM apart
  let majorStep: number | null = null;
  for (const step of [...candidateSteps].reverse()) {
    const ticks = tickValues(domainMin, domainMax, step);
    if (ticks.length < 2) continue;
    const spacings = mmSpacings(ticks, scale);
    if (spacings === null) continue;
    const minSpacing = Math.min(...spacings);
    if (minSpacing >= MIN_MINOR_SPACING_MM) {
      majorStep = step;
      break;
    }
  }

  if (majorStep === null) {
    // Fall back to just two endpoint ticks
    majorStep = valueSpan;
  }

  // Find mid and minor steps (next two finer)
  const idx = candidateSteps.findIndex(s => Math.abs(s - majorStep!) / majorStep! < 1e-9);
  const midStep   = idx > 0 ? candidateSteps[idx - 1] ?? null : null;
  const minorStep = idx > 1 ? candidateSteps[idx - 2] ?? null : null;

  // Build all tick values
  const allTicks: { value: number; level: 'major' | 'mid' | 'minor' }[] = [];
  const seen = new Set<number>();

  function addTicks(step: number, level: 'major' | 'mid' | 'minor') {
    for (const v of tickValues(domainMin, domainMax, step)) {
      const key = roundKey(v);
      if (!seen.has(key)) {
        seen.add(key);
        allTicks.push({ value: v, level });
      }
    }
  }

  if (minorStep !== null) addTicks(minorStep, 'minor');
  if (midStep   !== null) addTicks(midStep,   'mid');
  addTicks(majorStep, 'major');

  // Always include endpoints
  for (const v of [domainMin, domainMax]) {
    const key = roundKey(v);
    if (!seen.has(key)) {
      seen.add(key);
      allTicks.push({ value: v, level: 'major' });
    }
  }

  // Map to mm positions
  const withPos: Array<{ value: number; positionMm: number; level: 'major' | 'mid' | 'minor' }> = [];
  for (const t of allTicks) {
    const p = scale.position(t.value);
    if (!p.ok) continue;
    withPos.push({ value: t.value, positionMm: p.value, level: t.level });
  }

  // Sort by position
  withPos.sort((a, b) => a.positionMm - b.positionMm);

  // Remove duplicate positions (keep major over mid over minor)
  const deduped: typeof withPos = [];
  for (const t of withPos) {
    const last = deduped[deduped.length - 1];
    if (last && Math.abs(t.positionMm - last.positionMm) < 1e-9) {
      // Keep the higher-level one
      if (levelRank(t.level) > levelRank(last.level)) {
        deduped[deduped.length - 1] = t;
      }
    } else {
      deduped.push(t);
    }
  }

  // Decide which ticks get labels: major ticks that are ≥ 7 mm from neighbours
  // Endpoints are always labelled.
  const endpointPos = new Set<number>();
  for (const v of [domainMin, domainMax]) {
    const p = scale.position(v);
    if (p.ok) endpointPos.add(roundKey(p.value));
  }

  const majors = deduped.filter(t => t.level === 'major');

  // Greedy: start from first major, label it; skip until 7mm gap.
  const labelledPositions = new Set<number>();
  // Force endpoints
  for (const t of deduped) {
    if (endpointPos.has(roundKey(t.positionMm))) {
      labelledPositions.add(roundKey(t.positionMm));
    }
  }

  // Label major ticks with at least 7mm spacing
  let lastLabelMm: number | null = null;
  for (const t of majors) {
    if (labelledPositions.has(roundKey(t.positionMm))) {
      lastLabelMm = t.positionMm;
      continue;
    }
    if (lastLabelMm === null || Math.abs(t.positionMm - lastLabelMm) >= MIN_LABEL_SPACING_MM) {
      labelledPositions.add(roundKey(t.positionMm));
      lastLabelMm = t.positionMm;
    }
  }

  // Collect labelled values to format
  const labelledValues = deduped
    .filter(t => labelledPositions.has(roundKey(t.positionMm)))
    .map(t => t.value);

  // Format labels
  const labelMap = formatLabels(labelledValues);

  // Build final Tick array
  const ticks: Tick[] = deduped.map(t => ({
    value:      t.value,
    positionMm: t.positionMm,
    label:      labelledPositions.has(roundKey(t.positionMm))
                  ? (labelMap.get(roundKey(t.value)) ?? String(t.value))
                  : null,
    level:      t.level,
  }));

  // Check endpoints are labelled
  const endVals = new Set([roundKey(domainMin), roundKey(domainMax)]);
  const endsLabelled = ticks.some(t => endVals.has(roundKey(t.value)) && t.label !== null);

  return { ok: true, value: { ticks, endsLabelled } };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function levelRank(l: 'major' | 'mid' | 'minor'): number {
  return l === 'major' ? 2 : l === 'mid' ? 1 : 0;
}

/** Enumerate tick values for a step within [min, max]. */
function tickValues(min: number, max: number, step: number): number[] {
  if (step <= 0) return [];
  const start = Math.ceil(min / step - 1e-9) * step;
  const result: number[] = [];
  let v = start;
  while (v <= max + 1e-9 * Math.abs(max)) {
    // Snap to step multiple to avoid floating-point drift
    const snapped = Math.round(v / step) * step;
    if (snapped >= min - 1e-9 && snapped <= max + 1e-9) {
      result.push(snapped);
    }
    v += step;
    if (result.length > 100000) break; // safety
  }
  return result;
}

/** Returns array of mm distances between consecutive ticks, or null on error. */
function mmSpacings(values: number[], scale: ScaleFunction): number[] | null {
  const positions: number[] = [];
  for (const v of values) {
    const p = scale.position(v);
    if (!p.ok) return null;
    positions.push(p.value);
  }
  const spacings: number[] = [];
  for (let i = 1; i < positions.length; i++) {
    spacings.push(Math.abs(positions[i]! - positions[i - 1]!));
  }
  return spacings;
}

/** Stable hash key for a floating-point value. */
function roundKey(v: number): number {
  // Round to 9 decimal places to avoid floating-point aliasing
  return Math.round(v * 1e9) / 1e9;
}

/**
 * Format labels with the fewest significant digits that produce distinct strings
 * for every pair of adjacent labelled values.
 */
function formatLabels(values: number[]): Map<number, string> {
  const result = new Map<number, string>();
  if (values.length === 0) return result;
  if (values.length === 1) {
    const v = values[0]!;
    result.set(roundKey(v), formatValue(v, 4));
    return result;
  }

  // Find minimum digits needed globally
  let digits = 1;
  outer: for (; digits <= 12; digits++) {
    const strs = values.map(v => formatValue(v, digits));
    // Check all adjacent pairs are distinct
    for (let i = 1; i < strs.length; i++) {
      if (strs[i] === strs[i - 1]) continue outer;
    }
    // All distinct
    break;
  }

  for (const v of values) {
    result.set(roundKey(v), formatValue(v, digits));
  }
  return result;
}

function formatValue(v: number, digits: number): string {
  if (v === 0) return '0';
  // Use toPrecision but strip trailing zeros and unnecessary decimal point
  const s = v.toPrecision(digits);
  // If scientific notation would be more compact, use it; else trim
  if (s.includes('e')) return s;
  // Strip trailing zeros after decimal
  if (s.includes('.')) {
    return s.replace(/\.?0+$/, '');
  }
  return s;
}
