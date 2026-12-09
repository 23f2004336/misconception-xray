/**
 * Lightweight helpers for comparing a correct and a mistaken expression at
 * chosen values. Kept separate from the parser so the UI thread can use them
 * (e.g. for live sliders) without loading the LaTeX parser.
 */
import { num, type Expr } from './ast';
import { evaluate, type Assignment } from './evaluate';
import { childrenOf, withChildren } from './tree';

/** Replace every variable with its value. */
export function substitute(e: Expr, values: Assignment): Expr {
  if (e.kind === 'var') {
    const x = values[e.name];
    return x === undefined ? e : num(x);
  }
  const kids = childrenOf(e);
  return kids.length === 0 ? e : withChildren(e, kids.map((k) => substitute(k, values)));
}

export function relDiff(a: number, b: number): number {
  return Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b));
}

/** Evaluate both sides at the given values (for interactive sliders). */
export function compareAt(original: Expr, mistaken: Expr, values: Assignment) {
  const a = evaluate(original, values);
  const b = evaluate(mistaken, values);
  const defined = Number.isFinite(a) && Number.isFinite(b);
  return { original: a, mistaken: b, defined, equal: defined && relDiff(a, b) <= 1e-9 };
}
