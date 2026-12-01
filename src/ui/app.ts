/**
 * The haunted app shell: Summon (formula -> live sheet), the Crypt, and the story.
 * DOM only. All maths lives in src/engine, all drawing in src/render.
 */
import { buildNomogram, parseEquation, type Built } from '../engine/pipeline';
import { renderSheet, type SheetMeta } from '../render/sheet';
import { formatValue } from '../render/format';
import { SPECIMENS } from '../specimens';
import { Ruler } from './ruler';
import { DEFAULT_STATE, decodeState, encodeState, fromSpecimen, readRoute, type AppState, type VarState } from './state';
import { renderCrypt } from './crypt';
import { STORY_HTML } from './story';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

let state: AppState = DEFAULT_STATE();
let built: Built | null = null;
let ruler: Ruler | null = null;
let lastShapeKey = '';
let buildTimer = 0;
let hashTimer = 0;

export function start() {
  const route = readRoute(location.hash);
  if (route.token) {
    const s = decodeState(route.token);
    if (s) state = s;
  }
  wirePanel();
  renderCrypt($('#crypt-grid'), $('#filters'), (id) => {
    const sp = SPECIMENS.find((s) => s.id === id);
    if (!sp) return;
    state = fromSpecimen(sp);
    lastShapeKey = '';
    syncPanel();
    location.hash = '#/summon';
    rebuild(true);
    window.scrollTo({ top: 0 });
  });
  $('#view-story').innerHTML = STORY_HTML;
  syncPanel();
  rebuild(true);
  window.addEventListener('hashchange', route2view);
  route2view();
}

function route2view() {
  const r = readRoute(location.hash);
  for (const v of ['summon', 'crypt', 'story'] as const) {
    $(`#view-${v}`).hidden = v !== r.view;
  }
  document.querySelectorAll<HTMLAnchorElement>('.nav a').forEach((a) => {
    if (a.dataset.view === r.view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

// ---------------------------------------------------------------- panel

function wirePanel() {
  const f = $<HTMLInputElement>('#formula');
  f.addEventListener('input', () => {
    state.formula = f.value;
    state.specimenId = undefined;
    reconcileVars();
    renderVarCards();
    scheduleBuild();
  });
  $<HTMLInputElement>('#title').addEventListener('input', (e) => {
    state.title = (e.target as HTMLInputElement).value;
    scheduleBuild(60);
  });
  $<HTMLInputElement>('#medical').addEventListener('change', (e) => {
    state.medical = (e.target as HTMLInputElement).checked;
    scheduleBuild(0);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-paper]').forEach((b) =>
    b.addEventListener('click', () => {
      state.paper = b.dataset.paper === 'Letter' ? 'Letter' : 'A4';
      syncPaperButtons();
      scheduleBuild(0);
    }),
  );
  $('#print').addEventListener('click', () => {
    if (!built) return;
    rebuild(false);
    window.print();
  });
  $('#download').addEventListener('click', downloadSvg);
  $('#share').addEventListener('click', copyLink);
}

function syncPanel() {
  $<HTMLInputElement>('#formula').value = state.formula;
  $<HTMLInputElement>('#title').value = state.title;
  $<HTMLInputElement>('#medical').checked = state.medical;
  syncPaperButtons();
  reconcileVars();
  renderVarCards();
}

function syncPaperButtons() {
  document.querySelectorAll<HTMLButtonElement>('[data-paper]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.paper === state.paper)));
  const size = state.paper === 'Letter' ? 'letter portrait' : 'A4 portrait';
  $('#page-size').textContent = `@page { size: ${size}; margin: 0; }`;
  document.documentElement.style.setProperty('--print-w', state.paper === 'Letter' ? '215.9mm' : '210mm');
  document.documentElement.style.setProperty('--print-h', state.paper === 'Letter' ? '279.4mm' : '297mm');
}

/** Keeps a card for every input in the formula, remembering settings of ones already typed. */
function reconcileVars() {
  const eq = parseEquation(state.formula);
  if (!eq.ok) return;
  const next: Record<string, VarState> = {};
  for (const v of eq.value.inputs) next[v] = state.vars[v] ?? { label: '', unit: '', min: 1, max: 100 };
  state.vars = next;
}

function renderVarCards() {
  const eq = parseEquation(state.formula);
  const out = $('#output-card');
  const name = eq.ok ? eq.value.outputName : state.formula.split('=')[0]?.trim() || 'z';
  out.innerHTML = '';
  out.append(card(name, true, [
    field('Meaning', 'text', state.output.label, (v) => { state.output.label = v; scheduleBuild(60); }, 'e.g. drip rate'),
    field('Unit', 'text', state.output.unit, (v) => { state.output.unit = v; scheduleBuild(60); }, 'e.g. drops/min'),
  ]));
  const wrap = $('#var-cards');
  wrap.innerHTML = '';
  for (const [k, v] of Object.entries(state.vars)) {
    wrap.append(card(k, false, [
      field('Meaning', 'text', v.label, (x) => { v.label = x; scheduleBuild(60); }, 'what it measures'),
      field('Unit', 'text', v.unit, (x) => { v.unit = x; scheduleBuild(60); }, 'unit'),
      field('Lowest', 'num', String(v.min), (x) => { v.min = Number(x); scheduleBuild(); }),
      field('Highest', 'num', String(v.max), (x) => { v.max = Number(x); scheduleBuild(); }),
    ]));
  }
}

function card(sym: string, isOut: boolean, fields: HTMLElement[]): HTMLElement {
  const c = document.createElement('div');
  c.className = `var-card${isOut ? ' output' : ''}`;
  const s = document.createElement('div');
  s.className = 'sym';
  s.textContent = sym;
  s.title = sym;
  const stack = document.createElement('div');
  stack.className = 'stack';
  const rows: HTMLElement[] = [];
  for (let i = 0; i < fields.length; i += 2) {
    const r = document.createElement('div');
    r.className = 'field-row';
    r.append(...fields.slice(i, i + 2));
    rows.push(r);
  }
  stack.append(...rows);
  c.append(s, stack);
  return c;
}

function field(label: string, kind: 'text' | 'num', value: string, onInput: (v: string) => void, placeholder = ''): HTMLElement {
  const l = document.createElement('label');
  l.className = 'field';
  const span = document.createElement('span');
  span.textContent = label;
  const i = document.createElement('input');
  i.className = kind === 'num' ? 'num' : 'text';
  i.type = 'text';
  if (kind === 'num') i.inputMode = 'decimal';
  i.value = value;
  i.placeholder = placeholder;
  i.addEventListener('input', () => {
    if (kind === 'num') i.classList.toggle('bad', !Number.isFinite(Number(i.value)) || i.value.trim() === '');
    onInput(i.value);
  });
  l.append(span, i);
  return l;
}

// ---------------------------------------------------------------- build + sheet

function scheduleBuild(delay = 160) {
  clearTimeout(buildTimer);
  buildTimer = window.setTimeout(() => rebuild(false), delay);
}

function ranges(): Record<string, [number, number]> {
  return Object.fromEntries(Object.entries(state.vars).map(([k, v]) => [k, [v.min, v.max] as [number, number]]));
}

function meta(b: Built): SheetMeta {
  return {
    title: state.title || 'Untitled nomogram',
    formulaDisplay: state.formula.replace(/\*/g, '×').replace(/\//g, '÷'),
    output: { name: b.equation.outputName, label: state.output.label || b.equation.outputName, unit: state.output.unit },
    vars: Object.fromEntries(Object.entries(state.vars).map(([k, v]) => [k, { label: v.label || k, unit: v.unit }])),
    ranges: ranges(),
    // The printed sheet carries the reading on screen as its worked example.
    exampleInputs: { ...state.values },
    isMedical: state.medical,
    paperSize: state.paper,
    link: 'pswapnajit.github.io/deadreckon',
  };
}

function rebuild(animate: boolean) {
  const status = $('#status');
  const result = buildNomogram(state.formula, ranges(), state.paper);
  if (!result.ok) {
    status.className = 'status err';
    status.innerHTML = `<span class="glyph" aria-hidden="true">✕</span><span>${escapeHtml(result.error)}</span>`;
    setActions(false);
    return;
  }
  built = result.value;
  const cert = built.certificate;
  const kind = built.form.kind === 'product' ? 'product → logarithmic scales' : 'sum → linear scales';
  status.className = 'status ok';
  status.innerHTML = `<span class="glyph" aria-hidden="true">✦</span><span>Summoned. Reads to ±${cert.worstCasePercent.replace('%', '')}% on ${state.paper}.<br><span class="form-kind">${built.equation.inputs.length} inputs · ${kind}${built.geometry.pivotLines.length ? ` · ${built.geometry.pivotLines.length} pivot line${built.geometry.pivotLines.length > 1 ? 's' : ''}` : ''}</span></span>`;
  if (cert.warnAbove5Percent) {
    status.className = 'status err';
    status.innerHTML = `<span class="glyph" aria-hidden="true">!</span><span>${escapeHtml(cert.summary)}</span>`;
  }
  setActions(true);

  const svgText = renderSheet(built.geometry, cert, meta(built));
  if (!svgText.ok) return;
  const wrap = $('#sheet-wrap');
  const shapeKey = JSON.stringify([state.formula, ranges(), state.paper]);
  const animateNow = animate || shapeKey !== lastShapeKey;
  lastShapeKey = shapeKey;
  ruler?.destroy();
  wrap.innerHTML = svgText.value;
  const svg = wrap.querySelector('svg') as SVGSVGElement;
  svg.setAttribute('width', '100%');
  svg.removeAttribute('height');
  if (animateNow && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    svg.classList.add('summoning');
    setTimeout(() => svg.classList.remove('summoning'), 1600);
  }
  ruler = new Ruler(svg, built.geometry, state.values, {
    units: Object.fromEntries(Object.entries(state.vars).map(([k, v]) => [k, v.unit])),
    labels: Object.fromEntries(Object.entries(state.vars).map(([k, v]) => [k, v.label])),
    outputUnit: state.output.unit,
    outputName: state.output.label || built.equation.outputName,
  }, (c) => {
    state.values = c.values;
    renderReadout(c.answer, c.offScale);
    scheduleHash();
  });
  scheduleHash();
}

function renderReadout(answer: number | null, offScale: boolean) {
  if (!built) return;
  const r = $('#readout');
  const parts = built.equation.inputs.map((k) => {
    const v = state.vars[k]!;
    return `<div><div class="rk">${escapeHtml(v.label || k)}</div><div class="rv">${formatValue(state.values[k]!, 3)} ${escapeHtml(v.unit)}</div></div>`;
  });
  const ans = answer === null ? '—' : formatValue(answer, 3);
  r.innerHTML =
    parts.join('') +
    `<div class="anslabel">${escapeHtml(state.output.label || built.equation.outputName)}</div>` +
    `<div class="ans" aria-label="answer">${ans}<small>${escapeHtml(state.output.unit)}</small></div>` +
    `<div class="hint">${offScale ? 'That answer is off the other scale; the thread stops at its end.' : 'Drag the ember pins, or focus one and use the arrow keys. Drag the answer to solve backwards.'}</div>`;
}

function setActions(on: boolean) {
  for (const id of ['#print', '#download', '#share']) ($(id) as HTMLButtonElement).disabled = !on;
}

function scheduleHash() {
  clearTimeout(hashTimer);
  hashTimer = window.setTimeout(() => {
    if (readRoute(location.hash).view !== 'summon') return;
    history.replaceState(null, '', `#/summon?s=${encodeState(state)}`);
  }, 250);
}

function downloadSvg() {
  if (!built) return;
  const svg = renderSheet(built.geometry, built.certificate, meta(built));
  if (!svg.ok) return;
  const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg.value}`], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(state.title || 'nomogram').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase()}.svg`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Saved an SVG you can print at 100% from any computer.');
}

async function copyLink() {
  const url = `${location.origin}${location.pathname}#/summon?s=${encodeState(state)}`;
  try {
    await navigator.clipboard.writeText(url);
    toast('Link copied. Anyone who opens it gets this exact sheet.');
  } catch {
    toast(url);
  }
}

function toast(msg: string) {
  const t = $('#toast');
  t.textContent = msg;
  setTimeout(() => { if (t.textContent === msg) t.textContent = ''; }, 4000);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
