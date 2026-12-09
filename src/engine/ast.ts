/**
 * Our own expression tree ("AST" = abstract syntax tree).
 *
 * Why not use the parser's tree directly? Later, mal-rules (known wrong
 * rules such as (a+b)^2 -> a^2+b^2) are matched against this structure.
 * Owning a small, predictable tree keeps that matching simple and stable,
 * independent of how a third-party library chooses to represent things.
 *
 * Conventions:
 *  - Subtraction is stored as addition of a negation: a - b  =>  add[a, neg(b)].
 *  - Nested additions/multiplications are flattened: (a+b)+c => add[a, b, c].
 *  - Parentheses that change meaning are kept implicitly by the tree shape,
 *    e.g. -(x-4) is neg(add[x, neg(4)]), not add[neg(x), 4].
 */
export type Expr =
  | { kind: 'num'; value: number }
  | { kind: 'var'; name: string }
  | { kind: 'const'; name: 'pi' | 'e' }
  | { kind: 'add'; terms: Expr[] }
  | { kind: 'mul'; factors: Expr[] }
  | { kind: 'neg'; arg: Expr }
  | { kind: 'div'; num: Expr; den: Expr }
  | { kind: 'pow'; base: Expr; exp: Expr }
  | { kind: 'sqrt'; arg: Expr }
  | { kind: 'root'; arg: Expr; index: Expr }
  | { kind: 'abs'; arg: Expr };

export const num = (value: number): Expr => ({ kind: 'num', value });
export const v = (name: string): Expr => ({ kind: 'var', name });
export const neg = (arg: Expr): Expr => ({ kind: 'neg', arg });
export const div = (n: Expr, d: Expr): Expr => ({ kind: 'div', num: n, den: d });
export const pow = (base: Expr, exp: Expr): Expr => ({ kind: 'pow', base, exp });
export const sqrt = (arg: Expr): Expr => ({ kind: 'sqrt', arg });

/** Build a flattened sum: nested sums are merged into one list of terms. */
export function add(...terms: Expr[]): Expr {
  const flat: Expr[] = [];
  for (const t of terms) {
    if (t.kind === 'add') flat.push(...t.terms);
    else flat.push(t);
  }
  return flat.length === 1 ? flat[0]! : { kind: 'add', terms: flat };
}

/** Build a flattened product: nested products are merged into one list of factors. */
export function mul(...factors: Expr[]): Expr {
  const flat: Expr[] = [];
  for (const f of factors) {
    if (f.kind === 'mul') flat.push(...f.factors);
    else flat.push(f);
  }
  return flat.length === 1 ? flat[0]! : { kind: 'mul', factors: flat };
}

/** All variable names used in an expression, sorted for determinism. */
export function variables(e: Expr): string[] {
  const out = new Set<string>();
  const walk = (x: Expr): void => {
    switch (x.kind) {
      case 'var':
        out.add(x.name);
        return;
      case 'num':
      case 'const':
        return;
      case 'add':
        x.terms.forEach(walk);
        return;
      case 'mul':
        x.factors.forEach(walk);
        return;
      case 'neg':
      case 'sqrt':
      case 'abs':
        walk(x.arg);
        return;
      case 'div':
        walk(x.num);
        walk(x.den);
        return;
      case 'pow':
        walk(x.base);
        walk(x.exp);
        return;
      case 'root':
        walk(x.arg);
        walk(x.index);
        return;
    }
  };
  walk(e);
  return [...out].sort();
}

// ---------------------------------------------------------------------------
// Plain-text printing (for tests, debugging and developer tools).
// ---------------------------------------------------------------------------

const PREC: Record<Expr['kind'], number> = {
  add: 1,
  neg: 2,
  mul: 3,
  div: 3,
  pow: 5,
  num: 9,
  var: 9,
  const: 9,
  sqrt: 9,
  root: 9,
  abs: 9,
};

function wrap(e: Expr, minPrec: number): string {
  const s = toText(e);
  const needs = PREC[e.kind] < minPrec || (e.kind === 'num' && e.value < 0 && minPrec > 1);
  return needs ? `(${s})` : s;
}

export function toText(e: Expr): string {
  switch (e.kind) {
    case 'num':
      return String(e.value);
    case 'var':
      return e.name;
    case 'const':
      return e.name === 'pi' ? 'π' : 'e';
    case 'add':
      return e.terms
        .map((t, i) => {
          if (i === 0) return wrap(t, 2);
          if (t.kind === 'neg') return ` - ${wrap(t.arg, 2)}`;
          if (t.kind === 'num' && t.value < 0) return ` - ${-t.value}`;
          return ` + ${wrap(t, 2)}`;
        })
        .join('');
    case 'mul':
      return e.factors
        .map((f, i) => (i === 0 && f.kind === 'num' ? String(f.value) : wrap(f, 4)))
        .join('·');
    case 'neg':
      return `-${wrap(e.arg, 3)}`;
    case 'div':
      return `${wrap(e.num, 4)}/${wrap(e.den, 4)}`;
    case 'pow':
      return `${wrap(e.base, 6)}^${wrap(e.exp, 6)}`;
    case 'sqrt':
      return `√(${toText(e.arg)})`;
    case 'root':
      return `root(${toText(e.arg)}, ${toText(e.index)})`;
    case 'abs':
      return `|${toText(e.arg)}|`;
  }
}
