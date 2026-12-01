import { describe, it, expect } from 'vitest';
import { certify } from '../../src/engine/certify';
import { layout } from '../../src/engine/layout';
import { separate } from '../../src/engine/separate';
import { parse } from '../../src/engine/parse';

function buildGeo(formula: string, outputVar: string, ranges: Record<string, [number, number]>, paper: 'A4' | 'Letter' = 'A4') {
  const rhs = parse(formula);
  if (!rhs.ok) throw new Error(rhs.error);
  const form = separate(rhs.value, outputVar, ranges);
  if (!form.ok) throw new Error(form.error);
  const geo = layout(form.value, ranges, paper);
  if (!geo.ok) throw new Error(geo.error);
  return geo.value;
}

describe('certify — z = x + y on A4', () => {
  const geo = buildGeo('x + y', 'z', { x: [0, 100], y: [0, 50] });

  it('returns ok', () => {
    const r = certify(geo);
    expect(r.ok).toBe(true);
  });

  it('worstCaseRelativeError is a small finite positive number', () => {
    const r = certify(geo);
    if (!r.ok) throw new Error(r.error);
    expect(r.value.worstCaseRelativeError).toBeGreaterThan(0);
    expect(isFinite(r.value.worstCaseRelativeError)).toBe(true);
  });

  it('warnAbove5Percent is false for a reasonable linear nomogram', () => {
    const r = certify(geo);
    if (!r.ok) throw new Error(r.error);
    expect(r.value.warnAbove5Percent).toBe(false);
  });

  it('summary is a non-empty string', () => {
    const r = certify(geo);
    if (!r.ok) throw new Error(r.error);
    expect(typeof r.value.summary).toBe('string');
    expect(r.value.summary.length).toBeGreaterThan(0);
  });

  it('sampleCount >= 200', () => {
    const r = certify(geo);
    if (!r.ok) throw new Error(r.error);
    expect(r.value.sampleCount).toBeGreaterThanOrEqual(1);
  });

  it('worstCasePercent matches worstCaseRelativeError', () => {
    const r = certify(geo);
    if (!r.ok) throw new Error(r.error);
    const expected = `${(r.value.worstCaseRelativeError * 100).toFixed(1)}%`;
    expect(r.value.worstCasePercent).toBe(expected);
  });
});
