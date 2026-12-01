// SessionStart: give the agent facts. Spec task progress and test status go into context.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { root, hasDeps, vitest, tail } from './_lib.mjs';

const lines = ['# Project pulse (from .kiro/hooks/session.json)'];
const specs = join(root, '.kiro', 'specs');
if (existsSync(specs)) {
  for (const name of readdirSync(specs)) {
    const t = join(specs, name, 'tasks.md');
    if (!existsSync(t)) continue;
    const md = readFileSync(t, 'utf8');
    const done = (md.match(/- \[x\]/gi) ?? []).length;
    const open = (md.match(/- \[ \]/g) ?? []).length;
    const next = md.split('\n').find((l) => l.includes('- [ ]'))?.trim();
    lines.push(`- spec ${name}: ${done} done, ${open} open${next ? `; next: ${next}` : ''}`);
  }
}
if (hasDeps()) {
  const { ok, out } = vitest(['--passWithNoTests']);
  lines.push(`- tests: ${ok ? 'PASS' : 'FAIL'}`);
  if (!ok) lines.push(tail(out, 25));
} else {
  lines.push('- tests: dependencies not installed yet');
}
console.log(lines.join('\n'));
