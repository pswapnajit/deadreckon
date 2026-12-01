// PostFileSave on src/engine: the engine must stay pure (no DOM, no clock, no randomness, no eval).
import { readFileSync } from 'node:fs';
import { walk, root } from './_lib.mjs';
import { join, relative } from 'node:path';

const banned = [
  [/\bdocument\./, 'document'], [/\bwindow\./, 'window'], [/\blocalStorage\b/, 'localStorage'],
  [/\bDate\.now\b|\bnew Date\(/, 'clock'], [/\bMath\.random\b/, 'Math.random'],
  [/\beval\(|\bnew Function\(/, 'eval'], [/from ['"]\.\.\/(ui|render)\//, 'import from ui/render'],
];
const problems = [];
for (const f of walk(join(root, 'src', 'engine'))) {
  const lines = readFileSync(f, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (line.trim().startsWith('//') || line.trim().startsWith('*')) return;
    for (const [re, name] of banned) if (re.test(line)) problems.push(`${relative(root, f)}:${i + 1} uses ${name}`);
  });
}
if (!problems.length) { console.log('engine-purity: OK'); process.exit(0); }
console.log(`engine-purity: the engine must stay pure (see .kiro/steering/tech.md).\n${problems.join('\n')}`);
process.exit(1);
