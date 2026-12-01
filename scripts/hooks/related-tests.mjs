// PostFileSave on src/engine or tests: run the tests related to the saved file.
import { readStdinJson, hasDeps, vitest, tail, changedPath } from './_lib.mjs';

const ctx = readStdinJson();
if (!hasDeps()) { console.log('related-tests: dependencies not installed yet, skipped.'); process.exit(0); }
const file = changedPath(ctx);
const args = file ? ['related', file] : ['tests/engine'];
const { ok, out } = vitest(file ? ['--passWithNoTests', ...args.slice(1)] : ['--passWithNoTests', ...args]);
if (ok) { console.log(`related-tests: PASS${file ? ` (${file})` : ''}`); process.exit(0); }
console.log(`related-tests: FAIL. Fix before moving on.\n${tail(out)}`);
process.exit(1);
