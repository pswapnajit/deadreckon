/**
 * Formula text -> separable form -> geometry -> certificate, in one call.
 * Shared by the UI, the specimen library and the acceptance tests.
 */
import type { Result } from './ast';
import { variables } from './ast';
import { parse } from './parse';
import { separate, type SeparableForm } from './separate';
import { layout, type NomogramGeometry, type PaperSize } from './layout';
import { certify, type AccuracyCertificate } from './certify';

export type Equation = { outputName: string; rhs: string; inputs: string[] };

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Splits "rate = v * 20 / t" into its parts and lists the input variables in order of appearance. */
export function parseEquation(text: string): Result<Equation> {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: 'Write a formula, for example: rate = v * 20 / t' };
  const eq = trimmed.split('=');
  if (eq.length > 2) return { ok: false, error: 'Use a single "=" between the answer and the formula.' };
  const outputName = eq.length === 2 ? eq[0]!.trim() : 'z';
  const rhs = (eq.length === 2 ? eq[1]! : eq[0]!).trim();
  if (!NAME.test(outputName)) return { ok: false, error: `"${outputName}" is not a usable name for the answer. Use letters, digits or _.` };
  if (!rhs) return { ok: false, error: 'Write the formula after the "=".' };
  const ast = parse(rhs);
  if (!ast.ok) return ast;
  const vars = [...variables(ast.value)];
  // Keep order of first appearance in the text, which is how people think about inputs.
  const order = vars.sort((a, b) => indexOfWord(rhs, a) - indexOfWord(rhs, b));
  if (order.includes(outputName)) return { ok: false, error: `"${outputName}" cannot appear on both sides of the "=".` };
  if (order.length < 2) return { ok: false, error: 'A nomogram needs at least two inputs. Add another variable.' };
  if (order.length > 5) return { ok: false, error: 'DeadReckon draws up to five inputs on one sheet.' };
  return { ok: true, value: { outputName, rhs, inputs: order } };
}

function indexOfWord(text: string, word: string): number {
  const m = new RegExp(`(^|[^A-Za-z0-9_])${word}(?![A-Za-z0-9_])`).exec(text);
  return m ? m.index : Number.MAX_SAFE_INTEGER;
}

export type Built = {
  equation: Equation;
  form: SeparableForm;
  geometry: NomogramGeometry;
  certificate: AccuracyCertificate;
};

export function buildNomogram(
  formula: string,
  ranges: Record<string, [number, number]>,
  paper: PaperSize,
): Result<Built> {
  const eq = parseEquation(formula);
  if (!eq.ok) return eq;
  for (const v of eq.value.inputs) {
    const r = ranges[v];
    if (!r) return { ok: false, error: `Give "${v}" a lowest and highest value.` };
    if (!(Number.isFinite(r[0]) && Number.isFinite(r[1]))) return { ok: false, error: `"${v}" needs numbers for its range.` };
    if (!(r[0] < r[1])) return { ok: false, error: `The lowest value of "${v}" must be below its highest value.` };
  }
  const ast = parse(eq.value.rhs);
  if (!ast.ok) return ast;
  const form = separate(ast.value, eq.value.outputName, ranges);
  if (!form.ok) return form;
  const geometry = layout(form.value, ranges, paper);
  if (!geometry.ok) return geometry;
  const certificate = certify(geometry.value);
  if (!certificate.ok) return certificate;
  return { ok: true, value: { equation: eq.value, form: form.value, geometry: geometry.value, certificate: certificate.value } };
}
