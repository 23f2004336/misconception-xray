/**
 * Helpers for walking and rewriting expression trees.
 *
 * A "path" is the list of child indexes from the root to a node. For
 * x^2 + 3·(x+1) the path [1, 1] points at (x+1): child 1 of the sum is
 * 3·(x+1), and child 1 of that product is (x+1).
 */
import { add, mul, num, neg, type Expr } from './ast';

export type Path = readonly number[];

/** Deep structural equality: same shape, same numbers, same names. */
export function equals(a: Expr, b: Expr): boolean {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'num':
      return a.value === (b as typeof a).value;
    case 'var':
    case 'const':
      return a.name === (b as typeof a).name;
    default: {
      const ca = childrenOf(a);
      const cb = childrenOf(b);
      return ca.length === cb.length && ca.every((c, i) => equals(c, cb[i]!));
    }
  }
}

export function childrenOf(e: Expr): Expr[] {
  switch (e.kind) {
    case 'num':
    case 'var':
    case 'const':
      return [];
    case 'add':
      return e.terms;
    case 'mul':
      return e.factors;
    case 'neg':
    case 'sqrt':
    case 'abs':
      return [e.arg];
    case 'div':
      return [e.num, e.den];
    case 'pow':
      return [e.base, e.exp];
    case 'root':
      return [e.arg, e.index];
  }
}

/** Rebuild a node of the same kind with new children (sums/products re-flatten). */
export function withChildren(e: Expr, kids: Expr[]): Expr {
  const k = (i: number): Expr => kids[i]!;
  switch (e.kind) {
    case 'num':
    case 'var':
    case 'const':
      return e;
    case 'add':
      return add(...kids);
    case 'mul':
      return mul(...kids);
    case 'neg':
      return { kind: 'neg', arg: k(0) };
    case 'sqrt':
      return { kind: 'sqrt', arg: k(0) };
    case 'abs':
      return { kind: 'abs', arg: k(0) };
    case 'div':
      return { kind: 'div', num: k(0), den: k(1) };
    case 'pow':
      return { kind: 'pow', base: k(0), exp: k(1) };
    case 'root':
      return { kind: 'root', arg: k(0), index: k(1) };
  }
}

/** Every node in the tree with its path, parents before children. */
export function positions(e: Expr, path: number[] = []): { path: Path; node: Expr }[] {
  const out: { path: Path; node: Expr }[] = [{ path, node: e }];
  childrenOf(e).forEach((c, i) => out.push(...positions(c, [...path, i])));
  return out;
}

export function nodeAt(e: Expr, path: Path): Expr {
  let cur = e;
  for (const i of path) {
    const next = childrenOf(cur)[i];
    if (!next) throw new Error(`Invalid path ${path.join('.')}`);
    cur = next;
  }
  return cur;
}

export function replaceAt(e: Expr, path: Path, replacement: Expr): Expr {
  if (path.length === 0) return replacement;
  const [head, ...rest] = path;
  const kids = childrenOf(e).slice();
  const child = kids[head!];
  if (!child) throw new Error(`Invalid path ${path.join('.')}`);
  kids[head!] = replaceAt(child, rest, replacement);
  return withChildren(e, kids);
}

export function countNodes(e: Expr): number {
  return 1 + childrenOf(e).reduce((s, c) => s + countNodes(c), 0);
}

// ---------------------------------------------------------------------------
// Sign helpers
// ---------------------------------------------------------------------------

/** -e, folded: -(5) = -5, -(-x) = x. */
export function negate(e: Expr): Expr {
  if (e.kind === 'num') return num(-e.value);
  if (e.kind === 'neg') return e.arg;
  return neg(e);
}

/** Is this a visibly negative term, like -x or -3? */
export function isNegative(e: Expr): boolean {
  return e.kind === 'neg' || (e.kind === 'num' && e.value < 0);
}

/** The term without its leading minus sign. */
export function withoutSign(e: Expr): Expr {
  if (e.kind === 'neg') return e.arg;
  if (e.kind === 'num' && e.value < 0) return num(-e.value);
  return e;
}

// ---------------------------------------------------------------------------
// Terms: splitting "coefficient × rest", e.g. -3·x^2 -> { coef: -3, part: x^2 }
// ---------------------------------------------------------------------------

export interface Term {
  coef: number;
  /** null for a pure number. */
  part: Expr | null;
}

export function splitTerm(t: Expr): Term {
  if (t.kind === 'num') return { coef: t.value, part: null };
  if (t.kind === 'neg') {
    const s = splitTerm(t.arg);
    return { coef: -s.coef, part: s.part };
  }
  if (t.kind === 'mul') {
    let coef = 1;
    const rest: Expr[] = [];
    for (const f of t.factors) {
      if (f.kind === 'num') coef *= f.value;
      else rest.push(f);
    }
    return { coef, part: rest.length === 0 ? null : mul(...rest) };
  }
  return { coef: 1, part: t };
}

export function buildTerm(coef: number, part: Expr | null): Expr {
  if (part === null) return num(coef);
  if (coef === 1) return part;
  if (coef === -1) return negate(part);
  return mul(num(coef), part);
}

/** Numbers fold together so rewrites display nicely: 2·3 -> 6, 2+3 -> 5. */
export function times(a: Expr, b: Expr): Expr {
  if (a.kind === 'num' && b.kind === 'num') return num(a.value * b.value);
  return mul(a, b);
}
export function plus(a: Expr, b: Expr): Expr {
  if (a.kind === 'num' && b.kind === 'num') return num(a.value + b.value);
  return add(a, b);
}

/** Factors of a product (a single non-product counts as one factor). */
export function factorsOf(e: Expr): Expr[] {
  return e.kind === 'mul' ? e.factors : [e];
}

/** Rebuild a product from factors; an empty list means 1. */
export function product(factors: Expr[]): Expr {
  if (factors.length === 0) return num(1);
  return mul(...factors);
}

/** Base and exponent of a power, treating a bare x as x^1. */
export function asPower(e: Expr): { base: Expr; exp: Expr } {
  return e.kind === 'pow' ? { base: e.base, exp: e.exp } : { base: e, exp: num(1) };
}
