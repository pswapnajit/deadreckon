/**
 * The complete printable sheet: one self-contained SVG in millimetres.
 *
 * The sheet must stand on its own on a clinic wall: title, formula, what every letter means
 * (with unit and range), how to read it, a worked example drawn on the scales, the accuracy
 * certificate, and a safety note for medical charts. Nothing on it needs the app.
 *
 * Invariant (S2-R10): every element lies inside the paper margins.
 * Invariant (S2-R12): rendering is deterministic: same inputs give the same string.
 */

import type { NomogramGeometry, PaperSize } from '../engine/layout';
import type { AccuracyCertificate } from '../engine/certify';
import { traceIsopleth } from '../engine/read';
import type { Result } from '../engine/ast';
import { esc, frameOf, n, renderGeometry, renderIsopleth } from './svg';
import { formatValue } from './format';

export type VarMeta = { label: string; unit: string };

export type SheetMeta = {
  title: string;
  /** Formula as people should read it, e.g. "rate = volume × 20 ÷ time". */
  formulaDisplay: string;
  output: { name: string; label: string; unit: string };
  vars: Record<string, VarMeta>;
  ranges: Record<string, [number, number]>;
  exampleInputs?: Record<string, number>;
  isMedical: boolean;
  paperSize: PaperSize;
  /** Optional source or note line, e.g. a reference. */
  note?: string;
  /** Optional link printed in the footer so anyone can redraw the sheet. */
  link?: string;
};

const SERIF = `Fraunces, 'Iowan Old Style', Georgia, serif`;
const MONO = `'JetBrains Mono', ui-monospace, Menlo, monospace`;
const CHAR_W = 0.6; // monospace advance as a fraction of font size

function wrap(text: string, fontMm: number, widthMm: number): string[] {
  const max = Math.max(8, Math.floor(widthMm / (fontMm * CHAR_W)));
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max) {
      if (cur) lines.push(cur);
      cur = w;
    } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}

function text(x: number, y: number, s: string, size: number, opts: { cls?: string; font?: string; weight?: number; anchor?: string; italic?: boolean } = {}): string {
  return `<text class="${opts.cls ?? 'dr-text'}" x="${n(x)}" y="${n(y)}" font-size="${n(size)}" font-family="${esc(opts.font ?? MONO)}"${opts.weight ? ` font-weight="${opts.weight}"` : ''}${opts.italic ? ' font-style="italic"' : ''}${opts.anchor ? ` text-anchor="${opts.anchor}"` : ''} fill="#000">${esc(s)}</text>`;
}

/** Ordered reading instructions that name the actual scales. */
export function howToRead(g: NomogramGeometry, meta: SheetMeta): string[] {
  const ins = g.columns.filter((c) => c.variable !== 'output');
  const name = (v: string) => meta.vars[v]?.label ?? v;
  const out = meta.output.label;
  if (ins.length === 2) {
    return [
      `1. Lay a straightedge from ${name(ins[0]!.variable)} to ${name(ins[1]!.variable)}.`,
      `2. Read ${out} where it crosses the ${meta.output.name} scale.`,
    ];
  }
  const steps = [`1. Lay a straightedge from ${name(ins[0]!.variable)} to ${name(ins[1]!.variable)}; mark where it crosses dashed line 1.`];
  for (let i = 2; i < ins.length; i++) {
    const last = i === ins.length - 1;
    steps.push(
      `${i}. From that mark, line up ${name(ins[i]!.variable)}${last ? '' : `; mark dashed line ${i}`}.`,
    );
  }
  steps.push(`${ins.length}. Read ${out} where the last line crosses the ${meta.output.name} scale.`);
  return steps;
}

export function renderSheet(g: NomogramGeometry, cert: AccuracyCertificate, meta: SheetMeta): Result<string> {
  const { widthMm: W, heightMm: H, marginMm: M } = g.paper;
  const f = frameOf(g);
  const right = W - M;
  const parts: string[] = [];

  // --- Title block (top 50 mm) -------------------------------------------------------
  parts.push(text(M, M + 7, meta.title, 7.2, { font: SERIF, weight: 600, cls: 'dr-title' }));
  parts.push(text(M, M + 13.5, meta.formulaDisplay, 3.6, { cls: 'dr-formula' }));

  // Legend: every scale with its meaning, unit and range.
  const legendW = W - 2 * M - 62 - 6;
  let y = M + 20.5;
  const ins = g.columns.filter((c) => c.variable !== 'output');
  for (const c of ins) {
    const v = meta.vars[c.variable];
    const r = meta.ranges[c.variable];
    const label = v?.label && v.label !== c.variable ? `  ${v.label}` : '';
    const line = `${c.variable}${label}${v?.unit ? ` (${v.unit})` : ''}${r ? ` · ${formatValue(r[0])} to ${formatValue(r[1])}` : ''}`;
    parts.push(text(M, y, line, 2.8, { cls: 'dr-legend' }));
    y += 3.9;
  }
  parts.push(text(M, y, `${meta.output.name}  ${meta.output.label}${meta.output.unit ? ` (${meta.output.unit})` : ''} · the answer`, 2.8, { cls: 'dr-legend', weight: 700 }));
  y += 5.2;

  // How to read.
  for (const step of howToRead(g, meta)) {
    for (const l of wrap(step, 2.6, legendW)) {
      parts.push(text(M, y, l, 2.6, { cls: 'dr-howto' }));
      y += 3.4;
    }
  }

  // Worked example (also drawn on the scales).
  let example = '';
  if (meta.exampleInputs) {
    const t = traceIsopleth(g, meta.exampleInputs);
    if (t.ok) {
      example = renderIsopleth(t.value, f);
      const given = ins
        .map((c) => `${c.variable} ${formatValue(meta.exampleInputs![c.variable]!)}${meta.vars[c.variable]?.unit ? ' ' + meta.vars[c.variable]!.unit : ''}`)
        .join(', ');
      const ans = `${meta.output.name} ≈ ${formatValue(t.value.value, 3)}${meta.output.unit ? ' ' + meta.output.unit : ''}`;
      for (const l of wrap(`Example (dashed line): ${given} → ${ans}`, 2.6, legendW)) {
        parts.push(text(M, y, l, 2.6, { cls: 'dr-example-text', italic: true }));
        y += 3.4;
      }
    }
  }

  // Certificate stamp (top right).
  const sw = 62;
  const sx = right - sw;
  const sy = M + 18;
  const ok = !cert.warnAbove5Percent;
  parts.push(
    `<g class="dr-cert ${ok ? 'dr-cert-ok' : 'dr-cert-warn'}">` +
      `<rect x="${n(sx)}" y="${n(sy)}" width="${sw}" height="21" rx="1.5" fill="none" stroke="#000" stroke-width="0.4"/>` +
      `<rect x="${n(sx + 1)}" y="${n(sy + 1)}" width="${sw - 2}" height="19" rx="1" fill="none" stroke="#000" stroke-width="0.15"/>` +
      text(sx + sw / 2, sy + 5.6, ok ? 'ACCURACY CERTIFIED' : 'ACCURACY WARNING', 2.6, { anchor: 'middle', weight: 700, cls: 'dr-cert-title' }) +
      text(sx + sw / 2, sy + 12.6, `±${cert.worstCasePercent.replace('%', '')} %`, 6, { anchor: 'middle', font: SERIF, weight: 600, cls: 'dr-cert-value' }) +
      text(sx + sw / 2, sy + 17.4, `worst case on this ${meta.paperSize} sheet`, 2.2, { anchor: 'middle', cls: 'dr-cert-sub' }) +
      `</g>`,
  );
  const certNote = wrap(
    `Checked at ${cert.sampleCount} points for a straightedge placed to ±0.25 mm. Print at 100%, not "fit to page".`,
    2.1,
    sw,
  );
  certNote.forEach((l, i) => parts.push(text(sx, sy + 24.5 + i * 2.8, l, 2.1, { cls: 'dr-cert-note' })));

  // Divider under the title block.
  const blockEnd = M + g.paper.titleBlockMm - 1.5;
  parts.push(`<line class="dr-rule" x1="${n(M)}" y1="${n(blockEnd)}" x2="${n(right)}" y2="${n(blockEnd)}" stroke="#000" stroke-width="0.25"/>`);

  // --- Scales --------------------------------------------------------------------------
  parts.push(renderGeometry(g));
  parts.push(example);

  // Scale names under each column.
  const foot = f.originY + f.heightMm;
  for (const c of g.columns) {
    const x = f.originX + c.xMm;
    const isOut = c.variable === 'output';
    const nm = isOut ? meta.output.name : c.variable;
    const unit = isOut ? meta.output.unit : meta.vars[c.variable]?.unit ?? '';
    parts.push(text(x, foot + 5.2, nm, 3.6, { anchor: 'middle', weight: 700, font: SERIF, cls: isOut ? 'dr-name dr-name-out' : 'dr-name' }));
    if (unit) parts.push(text(x, foot + 8.8, unit, 2.3, { anchor: 'middle', cls: 'dr-unit' }));
  }
  g.pivotLines.forEach((p, i) =>
    parts.push(text(f.originX + p.xMm, foot + 5.2, String(i + 1), 2.6, { anchor: 'middle', cls: 'dr-pivot-name' })),
  );

  // --- Footer --------------------------------------------------------------------------
  const fy = H - M - 1;
  if (meta.isMedical) {
    parts.push(
      text(M, fy - 3.6, 'Aid only. Check against your local protocol and a second person before giving any medicine.', 2.3, {
        weight: 700,
        cls: 'dr-medical',
      }),
    );
  }
  const footer = [meta.note, `Drawn by DeadReckon${meta.link ? ' · ' + meta.link : ''}`].filter(Boolean).join('   ');
  parts.push(text(M, fy, footer, 2.1, { cls: 'dr-footer' }));

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" class="dr-sheet" viewBox="0 0 ${n(W)} ${n(H)}" width="${n(W)}mm" height="${n(H)}mm" role="img" aria-label="${esc(`${meta.title} nomogram`)}">` +
    `<title>${esc(meta.title)}</title>` +
    `<rect class="dr-paper" x="0" y="0" width="${n(W)}" height="${n(H)}" fill="#fff"/>` +
    parts.join('') +
    `</svg>`;
  return { ok: true, value: svg };
}
