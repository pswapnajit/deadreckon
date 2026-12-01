import { readFileSync, writeFileSync } from 'node:fs';
const { frames, scenes } = JSON.parse(readFileSync('timeline.json', 'utf8'));
const LEAD = 0.35, TAIL = 0.9;
const starts = [];
let t = 0;
for (let s = 0; s < scenes.length; s++) {
  const from = scenes[s].from, to = s + 1 < scenes.length ? scenes[s + 1].from : frames.length;
  const dur = frames.slice(from, to).reduce((a, f) => a + f.d, 0);
  const need = scenes[s].narr + LEAD + TAIL;
  if (dur < need) frames[to - 1].d += need - dur;
  starts.push(t);
  t += Math.max(dur, need);
}
let list = '';
for (const f of frames) list += `file '${f.f}'\nduration ${f.d.toFixed(4)}\n`;
list += `file '${frames[frames.length - 1].f}'\n`;
writeFileSync('frames.txt', list);
writeFileSync('starts.json', JSON.stringify({ starts, total: t }));
// SRT captions
const lines = readFileSync('vo/lines.txt', 'utf8').trim().split('\n');
const ts = (x) => { const ms = Math.round(x * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
let srt = '', k = 1;
lines.forEach((line, i) => {
  // split each narration into sentence chunks, timed by character share
  const parts = line.match(/[^.?!]+[.?!]+/g) ?? [line];
  const total = parts.reduce((a, p) => a + p.length, 0);
  let at = starts[i] + LEAD;
  for (const p of parts) { const d = (scenes[i].narr * p.length) / total; srt += `${k++}\n${ts(at)} --> ${ts(at + d)}\n${p.trim()}\n\n`; at += d; }
});
writeFileSync('deadreckon.srt', srt);
console.log(starts.map((s) => s.toFixed(2)).join(' '), 'total', t.toFixed(1));
