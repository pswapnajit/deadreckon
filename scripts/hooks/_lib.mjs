// Shared helpers for Kiro hook scripts. Hooks receive session context as JSON on stdin.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

export const root = process.cwd();

export function readStdinJson() {
  try {
    const raw = readFileSync(0, 'utf8');
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function hasDeps() {
  return existsSync(join(root, 'node_modules', 'vitest'));
}

export function vitest(args) {
  const r = spawnSync('npx', ['vitest', 'run', '--reporter=dot', ...args], {
    cwd: root, encoding: 'utf8', timeout: 110_000,
  });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  return { ok: r.status === 0, out };
}

export function tail(text, lines = 40) {
  return text.split('\n').slice(-lines).join('\n');
}

export function walk(dir, ext = '.ts') {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name), ext) : e.name.endsWith(ext) ? [join(dir, e.name)] : []);
}

/** Finds a file path anywhere in the hook payload (field names vary by event). */
export function changedPath(ctx) {
  const s = JSON.stringify(ctx);
  const m = s.match(/"((?:[^"\\]|\\.)*?(?:src|tests)\/[^"\\]+\.ts)"/);
  return m ? m[1] : null;
}
