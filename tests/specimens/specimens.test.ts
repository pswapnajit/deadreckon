import { describe, expect, it } from 'vitest';
import { SPECIMENS, rangesOf } from '../../src/specimens';
import { buildNomogram } from '../../src/engine/pipeline';
import { traceIsopleth } from '../../src/engine/read';
import { parse } from '../../src/engine/parse';
import { evaluate } from '../../src/engine/ast';
import { renderSheet } from '../../src/render/sheet';

describe('the Crypt: every specimen keeps its promise', () => {
  for (const s of SPECIMENS) {
    for (const paper of ['A4', 'Letter'] as const) {
      it(`${s.id} on ${paper}: builds, certifies, and its worked example reads true`, () => {
        const b = buildNomogram(s.formula, rangesOf(s), paper);
        if (!b.ok) throw new Error(b.error);
        expect(b.value.certificate.worstCaseRelativeError).toBeLessThanOrEqual(s.promise);
        const t = traceIsopleth(b.value.geometry, s.example);
        if (!t.ok) throw new Error(t.error);
        const rhs = parse(s.formula.split('=')[1]!);
        if (!rhs.ok) throw new Error(rhs.error);
        const truth = evaluate(rhs.value, s.example);
        if (!truth.ok) throw new Error(truth.error);
        expect(Math.abs(t.value.value - truth.value) / truth.value).toBeLessThan(1e-9);
        const svg = renderSheet(b.value.geometry, b.value.certificate, {
          title: s.title, formulaDisplay: s.formulaDisplay,
          output: { name: b.value.equation.outputName, ...s.output },
          vars: s.vars, ranges: rangesOf(s), exampleInputs: s.example, isMedical: s.isMedical, paperSize: paper,
        });
        expect(svg.ok).toBe(true);
      });
    }
  }
});
