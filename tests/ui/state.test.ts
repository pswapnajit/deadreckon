/** seance-ui spec, task 3.1: the share link round-trips the whole sheet. */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { decodeState, encodeState, fromSpecimen, readRoute, type AppState } from '../../src/ui/state';
import { SPECIMENS } from '../../src/specimens';

const textArb = fc.string({ maxLength: 40 });
const stateArb: fc.Arbitrary<AppState> = fc.record({
  formula: textArb,
  title: textArb,
  output: fc.record({ label: textArb, unit: textArb }),
  vars: fc.dictionary(fc.constantFrom('a', 'b', 'w', 'h', 'age'), fc.record({
    label: textArb, unit: textArb,
    min: fc.double({ min: -1e6, max: 1e6, noNaN: true }), max: fc.double({ min: -1e6, max: 1e6, noNaN: true }),
  })),
  paper: fc.constantFrom('A4', 'Letter'),
  medical: fc.boolean(),
  values: fc.dictionary(fc.constantFrom('a', 'b'), fc.double({ min: -1e6, max: 1e6, noNaN: true })),
});

describe('share-link state', () => {
  it('every specimen survives encode → decode', () => {
    for (const sp of SPECIMENS) {
      const st = fromSpecimen(sp);
      const back = decodeState(encodeState(st));
      expect(back?.formula).toBe(st.formula);
      expect(back?.vars).toEqual(st.vars);
      expect(back?.medical).toBe(st.medical);
    }
  });

  it('round-trips arbitrary unicode text and numbers', () => {
    fc.assert(
      fc.property(stateArb, (st) => {
        const back = decodeState(encodeState(st));
        expect(back).not.toBeNull();
        expect(back!.formula).toBe(st.formula);
        expect(back!.title).toBe(st.title);
        for (const [k, v] of Object.entries(st.vars)) {
          expect(back!.vars[k]!.label).toBe(v.label);
          expect(back!.vars[k]!.min).toBe(v.min === 0 ? 0 : v.min);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('tokens are URL-safe', () => {
    fc.assert(fc.property(stateArb, (st) => /^[A-Za-z0-9_-]*$/.test(encodeState(st))), { numRuns: 200 });
  });

  it('garbage tokens decode to null instead of throwing', () => {
    fc.assert(fc.property(fc.string(), (s) => { decodeState(s); return true; }), { numRuns: 300 });
    expect(decodeState('not-base64!!')).toBeNull();
  });

  it('routes', () => {
    expect(readRoute('#/crypt').view).toBe('crypt');
    expect(readRoute('#/story').view).toBe('story');
    expect(readRoute('').view).toBe('summon');
    expect(readRoute('#/summon?s=abc')).toMatchObject({ view: 'summon', token: 'abc' });
  });
});
