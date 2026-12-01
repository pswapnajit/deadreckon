/**
 * The spirit thread: a live straightedge laid over the sheet.
 *
 * Drag (or arrow-key) the ember pins on any input scale and the thread re-lays itself
 * through the pivots to the answer. Drag the answer pin instead and DeadReckon solves
 * backwards for the last input you did not touch, exactly as you would with a real ruler.
 */
import type { NomogramGeometry, ScaleColumn } from '../engine/layout';
import { traceIsopleth } from '../engine/read';
import { formatValue } from '../render/format';

const NS = 'http://www.w3.org/2000/svg';

export type RulerChange = { values: Record<string, number>; answer: number | null; offScale: boolean };

export type RulerMeta = { units: Record<string, string>; labels: Record<string, string>; outputUnit: string; outputName: string };

function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

export class Ruler {
  private thread = el('g', { class: 'thread', 'pointer-events': 'none' });
  private pins = new Map<string, SVGGElement>();
  private answerTag = el('g', { class: 'answer-tag', 'pointer-events': 'none' });
  private lastTouched: string[] = [];
  private inputs: ScaleColumn[];
  private out: ScaleColumn;
  private ox: number;
  private oy: number;
  private H: number;
  private answer: number | null = null;

  constructor(
    private svg: SVGSVGElement,
    private g: NomogramGeometry,
    private values: Record<string, number>,
    private meta: RulerMeta,
    private onChange: (c: RulerChange) => void,
  ) {
    this.inputs = g.columns.filter((c) => c.variable !== 'output');
    this.out = g.columns.find((c) => c.variable === 'output')!;
    this.ox = g.drawingOriginMm.x;
    this.oy = g.drawingOriginMm.y;
    this.H = g.drawingHeightMm;
    for (const c of this.inputs) {
      const v = values[c.variable];
      const mid = c.scale.value((c.scale.rangeMin + c.scale.rangeMax) / 2);
      if (v === undefined || !Number.isFinite(v) || v < c.scale.domainMin || v > c.scale.domainMax) {
        this.values[c.variable] = mid.ok ? niceRound(mid.value) : c.scale.domainMin;
      }
    }
    svg.append(this.thread, this.answerTag);
    for (const c of [...this.inputs, this.out]) this.makePin(c);
    svg.addEventListener('pointerdown', this.onBackgroundDown);
    this.draw();
  }

  destroy() {
    this.svg.removeEventListener('pointerdown', this.onBackgroundDown);
    this.thread.remove();
    this.answerTag.remove();
    for (const p of this.pins.values()) p.remove();
  }

  private sx(xMm: number) { return this.ox + xMm; }
  private sy(pos: number) { return this.oy + this.H - pos; }

  private toSvg(evt: PointerEvent): { x: number; y: number } {
    const pt = this.svg.createSVGPoint();
    pt.x = evt.clientX;
    pt.y = evt.clientY;
    const m = this.svg.getScreenCTM();
    const p = m ? pt.matrixTransform(m.inverse()) : pt;
    return { x: p.x, y: p.y };
  }

  private labelOf(c: ScaleColumn) {
    return c.variable === 'output' ? this.meta.outputName : (this.meta.labels[c.variable] || c.variable);
  }
  private unitOf(c: ScaleColumn) {
    return c.variable === 'output' ? this.meta.outputUnit : this.meta.units[c.variable] ?? '';
  }

  private makePin(c: ScaleColumn) {
    const g = el('g', { class: 'pin', tabindex: 0, role: 'slider', 'aria-label': `${this.labelOf(c)} on the ${c.variable === 'output' ? 'answer' : 'input'} scale` });
    g.append(el('circle', { class: 'hit', r: 5 }), el('circle', { class: 'halo', r: 2.6 }), el('circle', { class: 'dot', r: 1.15 }));
    g.addEventListener('pointerdown', (e) => this.startDrag(e, c));
    g.addEventListener('keydown', (e) => this.onKey(e, c));
    this.svg.append(g);
    this.pins.set(c.variable, g);
  }

  private onBackgroundDown = (e: PointerEvent) => {
    if ((e.target as Element).closest('.pin')) return;
    const p = this.toSvg(e);
    let best: ScaleColumn | null = null;
    let bestD = 6;
    for (const c of [...this.inputs, this.out]) {
      const d = Math.abs(this.sx(c.xMm) - p.x);
      if (d < bestD && p.y >= this.oy - 3 && p.y <= this.oy + this.H + 3) { best = c; bestD = d; }
    }
    if (best) this.startDrag(e, best);
  };

  private startDrag(e: PointerEvent, c: ScaleColumn) {
    e.preventDefault();
    const target = this.pins.get(c.variable)!;
    target.focus({ preventScroll: true });
    this.svg.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => this.setFromPosition(c, this.oy + this.H - this.toSvg(ev).y);
    const up = (ev: PointerEvent) => {
      this.svg.releasePointerCapture(ev.pointerId);
      this.svg.removeEventListener('pointermove', move);
      this.svg.removeEventListener('pointerup', up);
      this.svg.removeEventListener('pointercancel', up);
    };
    this.svg.addEventListener('pointermove', move);
    this.svg.addEventListener('pointerup', up);
    this.svg.addEventListener('pointercancel', up);
    move(e);
  }

  private onKey(e: KeyboardEvent, c: ScaleColumn) {
    const cur = this.positionOf(c);
    if (cur === null) return;
    const step = e.shiftKey ? 5 : 0.5;
    let next: number | null = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = cur + step;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = cur - step;
    else if (e.key === 'PageUp') next = cur + 20;
    else if (e.key === 'PageDown') next = cur - 20;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = this.H;
    if (next === null) return;
    e.preventDefault();
    this.setFromPosition(c, next);
  }

  private positionOf(c: ScaleColumn): number | null {
    if (c.variable === 'output') return this.answer === null ? null : okOr(c.scale.position(this.answer), null);
    return okOr(c.scale.position(this.values[c.variable]!), null);
  }

  /** Moves a pin to a height on its scale (mm above the foot). */
  private setFromPosition(c: ScaleColumn, pos: number) {
    const p = Math.max(0, Math.min(this.H, pos));
    if (c.variable !== 'output') {
      const a = Math.min(c.scale.rangeMin, c.scale.rangeMax), b = Math.max(c.scale.rangeMin, c.scale.rangeMax);
      const v = c.scale.value(Math.max(a, Math.min(b, pos)));
      if (!v.ok) return;
      this.values[c.variable] = v.value;
      this.touch(c.variable);
      this.draw();
      return;
    }
    // Solve backwards: the last line runs from the last fixed point through the answer to the
    // input nobody touched most recently.
    const solveFor = this.solveTarget();
    const tr = traceIsopleth(this.g, this.values);
    if (!tr.ok) return;
    const idx = this.inputs.findIndex((i) => i.variable === solveFor);
    let ax: number, ay: number;
    if (this.inputs.length === 2) {
      const other = this.inputs[1 - idx]!;
      ax = other.xMm;
      ay = okOr(other.scale.position(this.values[other.variable]!), 0);
    } else {
      // Only the last input can be solved directly; anchor is the last pivot mark.
      const pv = tr.value.pivotPoints[tr.value.pivotPoints.length - 1]!;
      ax = pv.x;
      ay = pv.y;
    }
    const target = this.inputs[idx]!;
    const ox = this.out.xMm;
    const ty = ay + ((p - ay) * (target.xMm - ax)) / (ox - ax);
    const lo = Math.min(target.scale.rangeMin, target.scale.rangeMax);
    const hi = Math.max(target.scale.rangeMin, target.scale.rangeMax);
    const clamped = Math.max(lo, Math.min(hi, ty));
    const v = target.scale.value(clamped);
    if (!v.ok) return;
    this.values[target.variable] = v.value;
    this.draw(ty < lo - 0.01 || ty > hi + 0.01);
  }

  private solveTarget(): string {
    if (this.inputs.length > 2) return this.inputs[this.inputs.length - 1]!.variable;
    const touched = this.lastTouched[this.lastTouched.length - 1];
    return this.inputs.find((i) => i.variable !== touched)!.variable;
  }

  private touch(v: string) {
    this.lastTouched = [...this.lastTouched.filter((x) => x !== v), v];
  }

  private draw(offScale = false) {
    const tr = traceIsopleth(this.g, this.values);
    this.thread.replaceChildren();
    this.answerTag.replaceChildren();
    if (!tr.ok) {
      this.answer = null;
      this.onChange({ values: { ...this.values }, answer: null, offScale: true });
      return;
    }
    const t = tr.value;
    this.answer = t.value;
    for (const s of t.segments) {
      const end = this.inputs.length === 2 || s === t.segments[t.segments.length - 1] ? t.outputPoint : null;
      const x1 = this.sx(s.x1), y1 = this.sy(s.y1), x2 = this.sx(s.x2), y2 = this.sy(s.y2);
      // Extend 6 mm past both pins like a real ruler.
      const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
      const ex = (dx / L) * 6, ey = (dy / L) * 6;
      this.thread.append(
        el('line', { class: 'glow', x1, y1, x2, y2 }),
        el('line', { x1, y1, x2, y2 }),
        el('line', { class: 'ext', x1: x1 - ex, y1: y1 - ey, x2: x1, y2: y1 }),
        el('line', { class: 'ext', x1: x2, y1: y2, x2: x2 + ex, y2: y2 + ey }),
      );
      void end;
    }
    for (const p of t.pivotPoints) this.thread.append(el('circle', { class: 'pivot-mark', cx: this.sx(p.x), cy: this.sy(p.y), r: 1.3 }));

    // Pins.
    for (const c of this.inputs) {
      const pos = okOr(c.scale.position(this.values[c.variable]!), 0);
      this.placePin(c, pos, this.values[c.variable]!);
    }
    this.placePin(this.out, t.outputPoint.y, t.value);

    // Answer tag beside the output scale.
    const label = `${formatValue(t.value, 3)}${this.meta.outputUnit ? ' ' + this.meta.outputUnit : ''}`;
    const w = 3.2 + label.length * 1.75;
    const ax = this.sx(this.out.xMm) - w - 3.4;
    const ay = this.sy(t.outputPoint.y);
    this.answerTag.append(
      el('rect', { x: ax, y: ay - 2.6, width: w, height: 5.2, rx: 1.2 }),
      Object.assign(el('text', { x: ax + w / 2, y: ay + 0.1, 'font-size': 2.9, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-family': 'JetBrains Mono, monospace' }), { textContent: label }),
    );
    this.onChange({ values: { ...this.values }, answer: t.value, offScale });
  }

  private placePin(c: ScaleColumn, pos: number, value: number) {
    const pin = this.pins.get(c.variable)!;
    pin.setAttribute('transform', `translate(${this.sx(c.xMm)} ${this.sy(pos)})`);
    pin.setAttribute('aria-valuemin', String(c.scale.domainMin));
    pin.setAttribute('aria-valuemax', String(c.scale.domainMax));
    pin.setAttribute('aria-valuenow', String(value));
    const u = this.unitOf(c);
    pin.setAttribute('aria-valuetext', `${formatValue(value, 3)}${u ? ' ' + u : ''}`);
  }
}

function okOr<T>(r: { ok: true; value: T } | { ok: false; error: string }, fallback: T): T {
  return r.ok ? r.value : fallback;
}

function niceRound(v: number): number {
  if (v === 0) return 0;
  const p = 10 ** (Math.floor(Math.log10(Math.abs(v))) - 1);
  return Math.round(v / p) * p;
}
