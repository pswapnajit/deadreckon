/** Human number formatting shared by the sheet and the app. */
export function formatValue(v: number, sig = 4): string {
  if (!Number.isFinite(v)) return '—';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-3) return v.toExponential(Math.max(0, sig - 1)).replace('e+', 'e');
  return parseFloat(v.toPrecision(sig)).toString();
}
