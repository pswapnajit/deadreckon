import { describe, it, expect } from 'vitest';
import { generateTicks } from '../../src/engine/ticks';
import { buildScale } from '../../src/engine/scales';
import { parse } from '../../src/engine/parse';
import type { Term } from '../../src/engine/separate';

function linearTerm(varName: string): Term {
  const r = parse(varName);
  if (!r.ok) throw new Error(r.error);
  return { variable: varName, node: r.value };
}

describe('generateTicks — linear scale [0,100] at 200mm', () => {
  const term   = linearTerm('x');
  const scaleR = buildScale(term, 0, 100, 200, 'sum');
  if (!scaleR.ok) throw new Error(scaleR.error);
  const scale  = scaleR.value;

  it('returns ok', () => {
    const r = generateTicks(scale);
    expect(r.ok).toBe(true);
  });

  it('tick positions strictly increase', () => {
    const r = generateTicks(scale);
    if (!r.ok) throw new Error(r.error);
    const positions = r.value.ticks.map(t => t.positionMm);
    for (let i = 1; i < positions.length; i++) {
      expect(positions[i]!).toBeGreaterThan(positions[i - 1]!);
    }
  });

  it('endpoints are labelled', () => {
    const r = generateTicks(scale);
    if (!r.ok) throw new Error(r.error);
    const { ticks } = r.value;
    const minTick = ticks[0]!;
    const maxTick = ticks[ticks.length - 1]!;
    expect(minTick.label).not.toBeNull();
    expect(maxTick.label).not.toBeNull();
  });

  it('labelled ticks are at least 7mm apart', () => {
    const r = generateTicks(scale);
    if (!r.ok) throw new Error(r.error);
    const labelled = r.value.ticks.filter(t => t.label !== null);
    for (let i = 1; i < labelled.length; i++) {
      const gap = Math.abs(labelled[i]!.positionMm - labelled[i - 1]!.positionMm);
      expect(gap).toBeGreaterThanOrEqual(7.0 - 1e-9);
    }
  });

  it('endsLabelled is true', () => {
    const r = generateTicks(scale, { labelEnds: true });
    if (!r.ok) throw new Error(r.error);
    expect(r.value.endsLabelled).toBe(true);
  });

  it('at least one tick exists per 20 value units (reasonable density)', () => {
    const r = generateTicks(scale);
    if (!r.ok) throw new Error(r.error);
    // With 200mm and 100 units, should have more than 5 ticks
    expect(r.value.ticks.length).toBeGreaterThan(5);
  });

  it('label for 0 and 100 are present', () => {
    const r = generateTicks(scale);
    if (!r.ok) throw new Error(r.error);
    const labels = r.value.ticks
      .filter(t => t.label !== null)
      .map(t => t.value);
    expect(labels).toContain(0);
    expect(labels).toContain(100);
  });
});

describe('generateTicks — degenerate scale returns error', () => {
  it('zero-span scale', () => {
    const term = linearTerm('x');
    const scaleR = buildScale(term, 0, 100, 200, 'sum');
    if (!scaleR.ok) throw new Error(scaleR.error);
    // Manufacture a scale with zero height
    const fakeScale = {
      ...scaleR.value,
      domainMin: 5,
      domainMax: 5,
    };
    const r = generateTicks(fakeScale);
    expect(r.ok).toBe(false);
  });
});
