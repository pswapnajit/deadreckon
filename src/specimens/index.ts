/**
 * The Crypt: curated specimens. Data only.
 * Every specimen must certify under its promised accuracy on A4 (tests/specimens).
 */
import type { VarMeta } from '../render/sheet';

export type Audience = 'Clinic' | 'Field' | 'Classroom';

export type Specimen = {
  id: string;
  title: string;
  audience: Audience;
  blurb: string;
  formula: string;
  formulaDisplay: string;
  output: { label: string; unit: string };
  vars: Record<string, VarMeta & { range: [number, number] }>;
  example: Record<string, number>;
  isMedical: boolean;
  /** Worst-case reading error we promise on A4 (fraction). */
  promise: number;
  source: string;
};

export const SPECIMENS: Specimen[] = [
  {
    id: 'drip-rate',
    title: 'IV drip rate',
    audience: 'Clinic',
    blurb: 'Drops per minute for a gravity infusion with a 20 drops/mL giving set. For wards without pumps.',
    formula: 'rate = v * 20 / t',
    formulaDisplay: 'rate = volume × 20 ÷ time',
    output: { label: 'drip rate', unit: 'drops/min' },
    vars: {
      v: { label: 'volume to infuse', unit: 'mL', range: [100, 1000] },
      t: { label: 'time', unit: 'min', range: [30, 480] },
    },
    example: { v: 500, t: 240 },
    isMedical: true,
    promise: 0.02,
    source: 'Standard gravity-infusion formula: drops/min = volume (mL) × drop factor (drops/mL) ÷ time (min).',
  },
  {
    id: 'drip-any-set',
    title: 'IV drip rate, any giving set',
    audience: 'Clinic',
    blurb: 'Adds the giving set’s drop factor (10, 15, 20 or 60 drops/mL) as a third scale.',
    formula: 'rate = v * df / t',
    formulaDisplay: 'rate = volume × drop factor ÷ time',
    output: { label: 'drip rate', unit: 'drops/min' },
    vars: {
      v: { label: 'volume to infuse', unit: 'mL', range: [50, 1000] },
      df: { label: 'drop factor', unit: 'drops/mL', range: [10, 60] },
      t: { label: 'time', unit: 'min', range: [30, 720] },
    },
    example: { v: 1000, df: 15, t: 480 },
    isMedical: true,
    promise: 0.03,
    source: 'Standard gravity-infusion formula.',
  },
  {
    id: 'paracetamol-volume',
    title: 'Child paracetamol dose volume',
    audience: 'Clinic',
    blurb: 'Millilitres of oral suspension for a child’s weight, the dose per kilogram and the bottle strength.',
    formula: 'mL = w * d / c',
    formulaDisplay: 'mL = weight × dose per kg ÷ strength',
    output: { label: 'volume to give', unit: 'mL' },
    vars: {
      w: { label: 'weight', unit: 'kg', range: [3, 40] },
      d: { label: 'dose', unit: 'mg/kg', range: [10, 15] },
      c: { label: 'suspension strength', unit: 'mg/mL', range: [24, 50] },
    },
    example: { w: 12, d: 15, c: 24 },
    isMedical: true,
    promise: 0.03,
    source: 'Weight-based dosing; 120 mg/5 mL = 24 mg/mL and 250 mg/5 mL = 50 mg/mL suspensions.',
  },
  {
    id: 'bsa-mosteller',
    title: 'Body surface area (Mosteller)',
    audience: 'Clinic',
    blurb: 'BSA in m² from height and weight, used for chemotherapy and burns dosing.',
    formula: 'BSA = sqrt(h * w / 3600)',
    formulaDisplay: 'BSA = √(height × weight ÷ 3600)',
    output: { label: 'body surface area', unit: 'm²' },
    vars: {
      h: { label: 'height', unit: 'cm', range: [50, 210] },
      w: { label: 'weight', unit: 'kg', range: [3, 150] },
    },
    example: { h: 170, w: 70 },
    isMedical: true,
    promise: 0.02,
    source: 'Mosteller RD. Simplified calculation of body-surface area. N Engl J Med 1987;317:1098.',
  },
  {
    id: 'cockcroft-gault',
    title: 'Creatinine clearance (Cockcroft–Gault)',
    audience: 'Clinic',
    blurb: 'Kidney function estimate for adjusting drug doses (male; multiply by 0.85 for female).',
    formula: 'CrCl = (140 - age) * w / (72 * cr)',
    formulaDisplay: 'CrCl = (140 − age) × weight ÷ (72 × creatinine)',
    output: { label: 'creatinine clearance', unit: 'mL/min' },
    vars: {
      age: { label: 'age', unit: 'years', range: [18, 90] },
      w: { label: 'weight', unit: 'kg', range: [40, 120] },
      cr: { label: 'serum creatinine', unit: 'mg/dL', range: [0.5, 5] },
    },
    example: { age: 60, w: 70, cr: 1.2 },
    isMedical: true,
    promise: 0.03,
    source: 'Cockcroft DW, Gault MH. Nephron 1976;16:31–41.',
  },
  {
    id: 'bmi',
    title: 'Body mass index',
    audience: 'Clinic',
    blurb: 'BMI from weight and height, for screening without a calculator.',
    formula: 'BMI = w / h^2',
    formulaDisplay: 'BMI = weight ÷ height²',
    output: { label: 'body mass index', unit: 'kg/m²' },
    vars: {
      w: { label: 'weight', unit: 'kg', range: [30, 180] },
      h: { label: 'height', unit: 'm', range: [1.4, 2.1] },
    },
    example: { w: 70, h: 1.75 },
    isMedical: false,
    promise: 0.02,
    source: 'WHO definition of body mass index.',
  },
  {
    id: 'solar-battery',
    title: 'Off-grid battery size',
    audience: 'Field',
    blurb: 'Battery capacity for a daily load, days without sun and system voltage, at 50% depth of discharge.',
    formula: 'Ah = load * days / (V * 0.5)',
    formulaDisplay: 'Ah = daily load × days of autonomy ÷ (voltage × 0.5)',
    output: { label: 'battery capacity', unit: 'Ah' },
    vars: {
      load: { label: 'daily load', unit: 'Wh/day', range: [100, 5000] },
      days: { label: 'days of autonomy', unit: 'days', range: [1, 7] },
      V: { label: 'system voltage', unit: 'V', range: [12, 48] },
    },
    example: { load: 1200, days: 3, V: 24 },
    isMedical: false,
    promise: 0.03,
    source: 'Standard lead-acid sizing with 50% usable depth of discharge.',
  },
  {
    id: 'power',
    title: 'Electrical power from current',
    audience: 'Field',
    blurb: 'Heat in a resistor or cable: P = I² × R. Spot an overloaded wire without a meter’s maths.',
    formula: 'P = I^2 * R',
    formulaDisplay: 'P = current² × resistance',
    output: { label: 'power', unit: 'W' },
    vars: {
      I: { label: 'current', unit: 'A', range: [0.1, 20] },
      R: { label: 'resistance', unit: 'Ω', range: [0.1, 100] },
    },
    example: { I: 5, R: 2 },
    isMedical: false,
    promise: 0.025,
    source: 'Joule heating.',
  },
  {
    id: 'dead-reckoning',
    title: 'Dead reckoning',
    audience: 'Classroom',
    blurb: 'Distance run from speed and time: how sailors navigated before satellites, and our namesake.',
    formula: 'nm = kn * h',
    formulaDisplay: 'distance = speed × time',
    output: { label: 'distance run', unit: 'nautical miles' },
    vars: {
      kn: { label: 'speed', unit: 'knots', range: [1, 30] },
      h: { label: 'time', unit: 'hours', range: [0.25, 24] },
    },
    example: { kn: 6, h: 5 },
    isMedical: false,
    promise: 0.02,
    source: 'Distance = speed × time.',
  },
];

export function rangesOf(s: Specimen): Record<string, [number, number]> {
  return Object.fromEntries(Object.entries(s.vars).map(([k, v]) => [k, v.range]));
}
