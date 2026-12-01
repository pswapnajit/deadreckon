import { chromium } from 'playwright'; // npm i -D playwright
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
const DIR = process.env.DR_VIDEO_DIR ?? '/tmp/deadreckon-video'; // frames + timeline go here
const URL = process.env.DR_URL ?? 'https://pswapnajit.github.io/deadreckon/';
const NARR = [13.56, 13.93, 11.26, 8.56, 12.83, 11.42, 16.96, 3.74];
rmSync(`${DIR}/frames`, { recursive: true, force: true });
mkdirSync(`${DIR}/frames`, { recursive: true });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
const p = await ctx.newPage();
let n = 0, last = 0;
const frames = [];          // {f, d}
const scenes = [];          // {start index, narration}
const snap = async (d) => {
  const f = `frames/${String(n++).padStart(5, '0')}.jpg`;
  await p.screenshot({ path: `${DIR}/${f}`, type: 'jpeg', quality: 88 });
  const now = Date.now();
  frames.push({ f, d: d ?? Math.min(0.2, Math.max(1 / 30, (now - last) / 1000)) });
  last = Date.now();
};
const hold = (s) => { frames[frames.length - 1].d += s; };
const scene = (i) => scenes.push({ from: frames.length, narr: NARR[i] });
const live = async (sec) => { const end = Date.now() + sec * 1000; last = Date.now(); while (Date.now() < end) await snap(); };
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
async function drag(from, to, steps = 30, after) {
  await p.mouse.move(from.x, from.y); await p.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const t = ease(i / steps);
    await p.mouse.move(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
    await snap(1 / 30);
    if (after && (await after())) break;
  }
  await p.mouse.up();
}
async function dragUntil(i, dir, done, max = 160, near = () => false) {
  let pp = await pins(); const st = pp[i];
  await p.mouse.move(st.x, st.y); await p.mouse.down();
  let y = st.y;
  for (let k = 0; k < max; k++) {
    y += dir * (near(parseFloat(pp[i].v)) ? 0.5 : 3); await p.mouse.move(st.x, y); await snap(1 / 30);
    pp = await pins(); if (done(parseFloat(pp[i].v), pp)) break;
  }
  await p.mouse.up();
}
const pins = () => p.evaluate(() => [...document.querySelectorAll('.pin')].map((g) => { const r = g.querySelector('.dot').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: g.getAttribute('aria-label'), v: g.getAttribute('aria-valuetext') }; }));
const ans = () => p.evaluate(() => parseFloat(document.querySelector('.readout .ans')?.textContent ?? 'NaN'));
async function scrollTo(y, steps = 20) {
  const y0 = await p.evaluate(() => scrollY);
  for (let i = 1; i <= steps; i++) { await p.evaluate((v) => scrollTo(0, v), y0 + (y - y0) * ease(i / steps)); await snap(1 / 30); }
}
async function zoom(cx, cy, s1, steps = 30) {   // CSS zoom around a page point, re-rendered crisp
  for (let i = 1; i <= steps; i++) {
    const s = 1 + (s1 - 1) * ease(i / steps);
    await p.evaluate(([x, y, s]) => { const m = document.querySelector('main') ?? document.body; m.style.transformOrigin = `${x}px ${y}px`; m.style.transform = `scale(${s})`; }, [cx, cy + (await p.evaluate(() => scrollY)), s]);
    await snap(1 / 30);
  }
}
const unzoom = () => p.evaluate(() => { const m = document.querySelector('main') ?? document.body; m.style.transform = ''; });
async function card(name, cb) {
  await p.goto(`${new URL('./cards.html', import.meta.url).href}?card=${name}`); await p.waitForTimeout(400);
  for (let i = 0; i <= 18; i++) { await p.evaluate((o) => (document.body.style.opacity = o), i / 18); await snap(1 / 30); }
  if (cb) await cb();
}
async function fadeOut() { for (let i = 18; i >= 0; i--) { await p.evaluate((o) => (document.documentElement.style.opacity = o), i / 18); await snap(1 / 30); } }

// 1 — title
scene(0);
await card('title');
hold(13.6 - frames.reduce((a, f) => a + f.d, 0) + 0.6);
await fadeOut();

// 2 — summon a new formula
scene(1);
await p.goto(URL + '#/summon'); await p.waitForTimeout(1500);
await p.evaluate(() => document.documentElement.style.opacity = '1');
await snap(0.6);
await p.click('#formula', { clickCount: 3 }); await p.keyboard.press('Backspace'); await snap(0.3);
for (const ch of 'BSA = sqrt(h * w / 3600)') { await p.keyboard.type(ch); await snap(0.065); }
await p.waitForTimeout(250); await live(1.0);
const fill = async (sel, v) => { await p.locator(sel).fill(v); await p.waitForTimeout(120); await snap(0.22); };
await fill('#output-card input >> nth=0', 'body surface area');
await fill('#output-card input >> nth=1', 'm²');
await fill('#var-cards .var-card >> nth=0 >> input >> nth=0', 'height');
await fill('#var-cards .var-card >> nth=0 >> input >> nth=1', 'cm');
await fill('#var-cards .var-card >> nth=0 >> input >> nth=2', '50');
await fill('#var-cards .var-card >> nth=0 >> input >> nth=3', '210');
await fill('#var-cards .var-card >> nth=1 >> input >> nth=0', 'weight');
await fill('#var-cards .var-card >> nth=1 >> input >> nth=1', 'kg');
await fill('#var-cards .var-card >> nth=1 >> input >> nth=2', '3');
await fill('#var-cards .var-card >> nth=1 >> input >> nth=3', '150');
await p.fill('#title', 'Body surface area (Mosteller)'); await p.waitForTimeout(300);
await live(1.2);
hold(1.5);

// 3 — the spirit thread on the drip-rate specimen
scene(2);
await p.goto(URL + '#/crypt'); await p.waitForTimeout(600);
await p.getByRole('button', { name: 'Open IV drip rate', exact: true }).click(); await p.waitForTimeout(1500);
const top = await p.evaluate(() => document.querySelector('.dr-sheet').getBoundingClientRect().top + scrollY);
await p.evaluate((y) => scrollTo(0, y + 140), top); await p.waitForTimeout(300);
await snap(0.4);
let pp;
await dragUntil(1, -1, (v) => v <= 125);          // time up to ~2 hours
await snap(0.3);
await dragUntil(0, -1, (v) => v >= 600);          // volume to 600 mL (touched last, so the answer solves for time)
await snap(0.5);
await dragUntil(2, 1, (v) => v <= 30.04, 400, (v) => v < 33);    // drag the answer down to 30 drops/min
await snap(1.5);

// 4 — the certificate
scene(3);
const cert = await p.evaluate(() => { const e = document.querySelector('.dr-cert-value') ?? [...document.querySelectorAll('text')].find((t) => t.textContent.includes('ACCURACY')); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200);
const c2 = await p.evaluate(() => { const e = [...document.querySelectorAll('.dr-sheet text')].find((t) => t.textContent.includes('ACCURACY')); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 30 }; });
await p.evaluate(() => { const h = document.querySelector('header'); if (h) h.style.visibility = 'hidden'; });
await snap(0.3);
await zoom(c2.x, c2.y, 2.6, 36);
await snap(5.5);
await zoom(c2.x, c2.y, 1.0001, 1); await unzoom();
await p.evaluate(() => { const h = document.querySelector('header'); if (h) h.style.visibility = ''; });

// 5 — the Crypt and a three-input sheet
scene(4);
await p.goto(URL + '#/crypt'); await p.waitForTimeout(800);
await snap(0.8);
await scrollTo(620, 45);
await snap(0.5);
await scrollTo(0, 25);
await p.getByRole('button', { name: 'Open Creatinine clearance (Cockcroft–Gault)' }).click();
await live(1.0);
const top2 = await p.evaluate(() => document.querySelector('.dr-sheet').getBoundingClientRect().top + scrollY);
await scrollTo(top2 + 140, 20);
pp = await pins();
await drag(pp[0], { x: pp[0].x, y: pp[0].y + 160 }, 30);
await drag(pp[2], { x: pp[2].x, y: pp[2].y - 120 }, 30);
await snap(0.8);

// 6 — the printed sheet
scene(5);
const svg = await p.evaluate(() => { const s = document.querySelector('.dr-sheet').cloneNode(true); s.querySelectorAll('.thread,.answer-tag,.pin').forEach((e) => e.remove()); return s.outerHTML; });
const F = new URL('../../src/assets/fonts', import.meta.url).pathname;
await p.setContent(`<html><head><style>@font-face{font-family:Fraunces;src:url('file://${F}/Fraunces.woff2')}@font-face{font-family:'JetBrains Mono';src:url('file://${F}/JetBrainsMono.woff2')}
html,body{margin:0;height:100%;background:radial-gradient(ellipse at 50% 30%,#2a241e,#0b0a10 70%);overflow:hidden}
.paper{position:absolute;left:50%;top:30px;width:${(660 * 210) / 297}px;height:660px;transform:translateX(-50%);background:#fff;box-shadow:0 30px 80px #000a;}
.paper svg{width:100%;height:100%}.paper svg *{fill-opacity:1}.paper .dr-text,.paper text{fill:#000}</style></head><body><div class="paper">${svg}</div></body></html>`, { waitUntil: 'load' });
await p.evaluate(() => { const s = document.querySelector('.paper svg'); s.setAttribute('width', '100%'); s.setAttribute('height', '100%'); });
await p.waitForTimeout(500);
await snap(2.0);
await p.evaluate(() => (document.querySelector('main') ? 0 : document.body.appendChild(Object.assign(document.createElement('main'), { style: 'display:none' }))));
async function zoomPaper(ox, oy, s1, steps) {
  for (let i = 1; i <= steps; i++) { const s = 1 + (s1 - 1) * ease(i / steps); await p.evaluate(([x, y, s]) => { const e = document.querySelector('.paper'); e.style.transformOrigin = `${x}% ${y}%`; e.style.transform = `translateX(-50%) scale(${s})`; }, [ox, oy, s]); await snap(1 / 30); }
}
await zoomPaper(30, 96, 2.4, 45);
await snap(3.2);
await zoomPaper(30, 96, 1.0, 30);
await snap(1.0);

// 7 — Kiro
scene(6);
await card('kiro', async () => {
  for (let k = 0; k < 4; k++) { await p.evaluate((k) => document.querySelectorAll('.box')[k].classList.add('show'), k); await snap(k === 0 ? 2.2 : 3.0); }
  await p.evaluate(() => document.querySelector('.quote').classList.add('show')); await snap(5.0);
});

// 8 — outro
scene(7);
await card('outro');
await snap(4.5);

await b.close();
writeFileSync(`${DIR}/timeline.json`, JSON.stringify({ frames, scenes }));
console.log('frames', frames.length, 'total', frames.reduce((a, f) => a + f.d, 0).toFixed(1));
