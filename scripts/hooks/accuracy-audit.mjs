// Stop: before the agent declares victory, re-certify every crypt specimen.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { root, hasDeps, vitest, tail } from './_lib.mjs';

const suite = join(root, 'tests', 'specimens');
if (!hasDeps() || !existsSync(suite)) { console.log('accuracy-audit: no specimen suite yet, skipped.'); process.exit(0); }
const { ok, out } = vitest(['tests/specimens']);
if (ok) { console.log('accuracy-audit: every specimen meets its promised accuracy.'); process.exit(0); }
console.log(JSON.stringify({ decision: 'block', reason: `A specimen fails its accuracy certificate. Fix it before stopping.\n${tail(out, 30)}` }));
process.exit(1);
