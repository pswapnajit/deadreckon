/** The Crypt: the specimen library, each card showing its real sheet. */
import { SPECIMENS, rangesOf } from '../specimens';
import { buildNomogram } from '../engine/pipeline';
import { renderSheet } from '../render/sheet';

export function renderCrypt(grid: HTMLElement, filters: HTMLElement, open: (id: string) => void) {
  const cards: HTMLButtonElement[] = [];
  for (const s of SPECIMENS) {
    const b = buildNomogram(s.formula, rangesOf(s), 'A4');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'card';
    btn.dataset.audience = s.audience;
    btn.setAttribute('aria-label', `Open ${s.title}`);
    const thumb = document.createElement('div');
    thumb.className = 'thumb';
    if (b.ok) {
      const svg = renderSheet(b.value.geometry, b.value.certificate, {
        title: s.title, formulaDisplay: s.formulaDisplay,
        output: { name: b.value.equation.outputName, ...s.output },
        vars: s.vars, ranges: rangesOf(s), exampleInputs: s.example, isMedical: s.isMedical, paperSize: 'A4',
      });
      if (svg.ok) thumb.innerHTML = svg.value;
      thumb.querySelector('svg')?.setAttribute('aria-hidden', 'true');
    }
    const body = document.createElement('div');
    body.className = 'card-body';
    const cert = b.ok ? ` · ±${b.value.certificate.worstCasePercent}` : '';
    body.innerHTML = `<span class="chip ${s.audience}">${s.audience}</span><h3></h3><p class="blurb"></p><p class="formula"></p>`;
    body.querySelector('h3')!.textContent = s.title;
    body.querySelector('.blurb')!.textContent = s.blurb;
    body.querySelector('.formula')!.textContent = `${s.formulaDisplay}${cert}`;
    btn.append(thumb, body);
    btn.addEventListener('click', () => open(s.id));
    grid.append(btn);
    cards.push(btn);
  }
  filters.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((f) =>
    f.addEventListener('click', () => {
      filters.querySelectorAll('[data-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x === f)));
      for (const c of cards) c.hidden = f.dataset.filter !== 'all' && c.dataset.audience !== f.dataset.filter;
    }),
  );
}
