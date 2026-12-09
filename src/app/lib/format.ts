/** Display helpers shared by the screens. */

/** A readable number: integers as-is, decimals to at most 4 places, undefined as "undefined". */
export function formatValue(n: number): string {
  if (!Number.isFinite(n)) return 'undefined';
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toFixed(4)));
}

/** LaTeX for a variable assignment, e.g. "x = 2,\ y = 3". */
export function assignmentLatex(values: Record<string, number>): string {
  return Object.entries(values)
    .map(([k, v]) => `${k} = ${formatValue(v)}`)
    .join(',\\ ');
}
