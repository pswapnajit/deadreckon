/**
 * Accuracy certificate for a completed NomogramGeometry.
 *
 * Method (from nomography.md):
 *   Sample ≥ 200 uniformly-spaced values of z over [z_min, z_max].
 *   For each sample z, estimate slope s = dY/dz via central finite difference.
 *   Reading error at z: 0.25 / |s|.
 *   Relative reading error: (0.25 / |s|) / |z|.
 *   Report the worst case.
 *
 * Invariant (R7.1): worstCaseRelativeError is a finite non-negative number.
 */

import type { Result } from './ast';
import type { NomogramGeometry } from './layout';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AccuracyCertificate = {
  worstCaseRelativeError: number;
  worstCasePercent:       string;
  sampleCount:            number;
  warnAbove5Percent:      boolean;
  summary:                string;
};

// ---------------------------------------------------------------------------
// certify
// ---------------------------------------------------------------------------

/**
 * Certifies the worst-case reading error across the nomogram output scale.
 *
 * Invariant (R7.1): worstCaseRelativeError is a finite non-negative number.
 */
export function certify(geometry: NomogramGeometry): Result<AccuracyCertificate> {
  const outCol = geometry.columns.find(c => c.variable === 'output');
  if (!outCol) {
    return { ok: false, error: `No output scale found in the geometry; cannot certify.` };
  }

  const { scale } = outCol;
  const { domainMin: zMin, domainMax: zMax } = scale;

  if (zMax - zMin < 1e-12) {
    return { ok: false, error: `Output scale has zero range [${zMin}, ${zMax}]; the formula produces a constant output.` };
  }

  const N      = 200;
  const h      = (zMax - zMin) / 2000; // finite-difference step
  let worstRel = 0;
  let sampleCount = 0;

  for (let i = 0; i <= N; i++) {
    const z = zMin + (zMax - zMin) * (i / N);

    // Central finite difference: s = dY/dz
    const zLo = z - h;
    const zHi = z + h;

    // Stay within domain
    if (zLo < zMin || zHi > zMax) continue;

    const pLo = scale.position(zLo);
    const pHi = scale.position(zHi);
    if (!pLo.ok || !pHi.ok) continue;

    const s = (pHi.value - pLo.value) / (2 * h);
    if (!isFinite(s) || Math.abs(s) < 1e-15) continue;

    const absErr = 0.25 / Math.abs(s);
    if (!isFinite(absErr)) continue;

    // Relative to the value being read (what a nurse cares about: "within 2% of the true
    // dose"). Near zero on additive scales, fall back to 10% of the largest magnitude so the
    // percentage stays meaningful instead of exploding.
    const floor = 0.1 * Math.max(Math.abs(zMin), Math.abs(zMax));
    const relErr = absErr / Math.max(Math.abs(z), floor);
    if (!isFinite(relErr)) continue;

    if (relErr > worstRel) worstRel = relErr;
    sampleCount++;
  }

  if (sampleCount === 0) {
    return { ok: false, error: `No valid sample points found; cannot certify accuracy.` };
  }

  const paperName = geometry.paper.widthMm > 212 ? 'Letter' : 'A4';
  const worstPct  = (worstRel * 100).toFixed(1);
  const warn      = worstRel > 0.05;
  const summary   = warn
    ? `Worst-case reading error is ${worstPct}% — above the 5% threshold. Narrow the ranges or use a larger paper size.`
    : `Reads to ±${worstPct}% anywhere on this sheet at ${paperName}.`;

  return {
    ok: true,
    value: {
      worstCaseRelativeError: worstRel,
      worstCasePercent:       `${worstPct}%`,
      sampleCount,
      warnAbove5Percent:      warn,
      summary,
    },
  };
}
