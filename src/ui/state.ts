/** App state and its share-link encoding (everything lives in the URL hash; no server). */
import type { PaperSize } from '../engine/layout';
import { SPECIMENS, type Specimen } from '../specimens';

export type VarState = { label: string; unit: string; min: number; max: number };

export type AppState = {
  formula: string;
  title: string;
  output: { label: string; unit: string };
  vars: Record<string, VarState>;
  paper: PaperSize;
  medical: boolean;
  /** Where the spirit thread is pinned, per input. */
  values: Record<string, number>;
  specimenId?: string;
};

export function fromSpecimen(s: Specimen): AppState {
  return {
    formula: s.formula,
    title: s.title,
    output: { ...s.output },
    vars: Object.fromEntries(
      Object.entries(s.vars).map(([k, v]) => [k, { label: v.label, unit: v.unit, min: v.range[0], max: v.range[1] }]),
    ),
    paper: 'A4',
    medical: s.isMedical,
    values: { ...s.example },
    specimenId: s.id,
  };
}

export const DEFAULT_STATE = (): AppState => fromSpecimen(SPECIMENS[0]!);

function b64url(s: string): string {
  return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(s: string): string {
  return decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
}

export function encodeState(st: AppState): string {
  return b64url(JSON.stringify(st));
}

export function decodeState(token: string): AppState | null {
  try {
    const o = JSON.parse(unb64url(token)) as Partial<AppState>;
    if (typeof o.formula !== 'string' || typeof o.vars !== 'object' || !o.vars) return null;
    return {
      formula: o.formula,
      title: typeof o.title === 'string' ? o.title : 'My nomogram',
      output: o.output && typeof o.output === 'object' ? { label: String(o.output.label ?? ''), unit: String(o.output.unit ?? '') } : { label: '', unit: '' },
      vars: Object.fromEntries(
        Object.entries(o.vars).map(([k, v]) => [k, {
          label: String((v as VarState).label ?? ''), unit: String((v as VarState).unit ?? ''),
          min: Number((v as VarState).min), max: Number((v as VarState).max),
        }]),
      ),
      paper: o.paper === 'Letter' ? 'Letter' : 'A4',
      medical: Boolean(o.medical),
      values: o.values && typeof o.values === 'object' ? Object.fromEntries(Object.entries(o.values).map(([k, v]) => [k, Number(v)])) : {},
    };
  } catch {
    return null;
  }
}

export type Route = { view: 'summon' | 'crypt' | 'story'; token?: string };

export function readRoute(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  const [path, query] = h.split('?');
  const token = new URLSearchParams(query ?? '').get('s') ?? undefined;
  if (path === 'crypt') return { view: 'crypt' };
  if (path === 'story') return { view: 'story' };
  return { view: 'summon', token };
}
